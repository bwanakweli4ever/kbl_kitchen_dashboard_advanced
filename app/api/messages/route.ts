import { type NextRequest, NextResponse } from "next/server"
import { config } from "@/lib/config"
import { withUtcTimes } from "@/lib/time"
import { contactKey, isPhoneNumber } from "@/lib/contact"

const API_BASE_URL = process.env.WHATSAPP_API_URL || config.api.baseUrl
// Just long enough to share one answer between requests made at the same moment. This was two
// minutes, which delayed alerts and made open chats show old messages after a live event.
const MESSAGE_CACHE_TTL_MS = 2000
const MESSAGE_CACHE_MAX_ENTRIES = 200
const MESSAGE_NAME_RESOLUTION_VERSION = "v2"
const messageResponseCache = new Map<string, { data: any; at: number }>()

function rememberResponse(key: string, data: any) {
  if (messageResponseCache.size >= MESSAGE_CACHE_MAX_ENTRIES) messageResponseCache.clear()
  messageResponseCache.set(key, { data, at: Date.now() })
}

function isSupportAlias(value: string | null | undefined) {
  const normalized = (value || "").trim().toLowerCase()
  if (!normalized) return false
  return ["kitchen support", "support", "customer support", "admin", "agent"].includes(normalized)
}

function fallbackCustomerName(waId: string | null | undefined) {
  return "Unknown Customer"
}

function isWeakCustomerName(value: string | null | undefined) {
  const normalized = (value || "").trim().toLowerCase()
  return !normalized || normalized === "unknown customer" || normalized === "customer" || isSupportAlias(normalized)
}

function resolveCustomerName(profileName: string | null | undefined, userName: string | null | undefined, waId: string | null | undefined) {
  if (!isWeakCustomerName(profileName)) return (profileName || "").trim()
  if (!isWeakCustomerName(userName)) return (userName || "").trim()
  return fallbackCustomerName(waId)
}

// The WhatsApp log labels every row "inbound", even the kitchen's own replies; those are the ones
// stored as message_type "sent". Without this, replies show up as if the customer had sent them.
function withDirection(m: any) {
  if (!m) return m
  const type = String(m.message_type || "").toLowerCase()
  if (type === "sent" || type === "outbound") return { ...m, direction: "outbound" }
  return { ...m, direction: m.direction || "inbound" }
}

async function fetchRecentWhatsapp(token: string, limit: string): Promise<any[] | null> {
  try {
    const response = await fetch(`${API_BASE_URL}/messages/?limit=${encodeURIComponent(limit)}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(config.api.timeout),
    })
    if (!response.ok) return null
    const data = await response.json()
    if (!Array.isArray(data?.messages)) return null
    return data.messages.map((m: any) => ({ ...withDirection(m), channel: "whatsapp" }))
  } catch {
    return null
  }
}

// The key includes the caller's token, so a cached answer is never given to someone else.
function buildMessageCacheKey(token: string, limit: string, offset: string, wa_id: string | null, order_id: string | null, message_type: string | null, is_order: string | null) {
  return [MESSAGE_NAME_RESOLUTION_VERSION, token, limit, offset, wa_id || '', order_id || '', message_type || '', is_order || ''].join('|')
}

export async function GET(request: NextRequest) {
  let cacheKey = ""
  try {
    const authorization = request.headers.get("authorization")

    if (!authorization) {
      return NextResponse.json({ error: "Authorization header required" }, { status: 401 })
    }

    const token = authorization.replace("Bearer ", "")

    const url = new URL(request.url)
    const limit = url.searchParams.get("limit") || "50"
    const offset = url.searchParams.get("offset") || "0"
    const wa_id = url.searchParams.get("wa_id")
    const order_id = url.searchParams.get("order_id")
    const message_type = url.searchParams.get("message_type")
    const is_order = url.searchParams.get("is_order")
    const summaryOnly = !wa_id && !order_id && !message_type && !is_order
    // Used by the alert watcher: also return the newest WhatsApp messages.
    const includeWhatsapp = url.searchParams.get("whatsapp") === "1"
    cacheKey = buildMessageCacheKey(token, limit, offset, wa_id, order_id, message_type, is_order) + (includeWhatsapp ? "|wa" : "")

    const cachedResponse = messageResponseCache.get(cacheKey)
    if (cachedResponse && Date.now() - cachedResponse.at <= MESSAGE_CACHE_TTL_MS) {
      return NextResponse.json(cachedResponse.data)
    }

    let appChatMessages: any[] = []
    let summaryConversationFetchAttempted = false
    let summaryConversationFetchSucceeded = false
    const requestedWaIdNormalized = contactKey(wa_id)

    if (wa_id) {
      const chatUrl = new URL(`${API_BASE_URL}/api/chat/messages`)
      chatUrl.searchParams.set("wa_id", wa_id)
      chatUrl.searchParams.set("limit", limit)
      chatUrl.searchParams.set("offset", offset)
      if (order_id) chatUrl.searchParams.set("order_id", order_id)

      const chatController = new AbortController()
      const chatTimeoutId = setTimeout(() => chatController.abort(), config.api.timeout)

      try {
        const chatResponse = await fetch(chatUrl.toString(), {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          signal: chatController.signal,
        })
        clearTimeout(chatTimeoutId)

        if (chatResponse.ok) {
          const chatData = await chatResponse.json()
          const chatMessages = Array.isArray(chatData) ? chatData : []
            appChatMessages = chatMessages.map((m: any) => ({
              id: m.id,
              wa_id: m.user_id,
              profile_name: resolveCustomerName(m.profile_name, m.user_name, m.user_id),
              message_type: m.message_type || "text",
              body: m.message || "",
              is_order: m.order_id != null,
              created_at: m.created_at,
              direction: m.is_from_customer ? "inbound" : "outbound",
              order_id: m.order_id,
            })).filter((m: any) => contactKey(m.wa_id) === requestedWaIdNormalized)
        }
      } catch (e) {
        clearTimeout(chatTimeoutId)
      }
    }

    if (!wa_id) {
      summaryConversationFetchAttempted = true
      const convoController = new AbortController()
      // Use a longer timeout for conversation summary — this endpoint aggregates across all messages
      const convoTimeoutId = setTimeout(() => convoController.abort(), Math.max(config.api.timeout, 25000))
      try {
        const convoResponse = await fetch(`${API_BASE_URL}/api/chat/conversations`, {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          signal: convoController.signal,
        })
        clearTimeout(convoTimeoutId)
        if (convoResponse.ok) {
          const conversations = await convoResponse.json()
          if (Array.isArray(conversations)) {
            appChatMessages = conversations.map((c: any, index: number) => ({
              id: c.id ?? index + 1,
              wa_id: c.user_id,
              profile_name: resolveCustomerName(c.profile_name, c.user_name, c.user_id),
              message_type: "text",
              body: c.message || "",
              is_order: false,
              created_at: c.created_at || new Date().toISOString(),
              // Older backends don't send is_from_customer; then we can only assume "inbound"
              // and the dashboard filters out its own recent replies instead.
              direction: c.is_from_customer === false ? "outbound" : "inbound",
            }))
            summaryConversationFetchSucceeded = true
          }
        } else {
          console.warn("⚠️ Conversation summary fetch failed:", convoResponse.status)
        }
      } catch (e) {
        clearTimeout(convoTimeoutId)
        console.warn("⚠️ Conversation summary fetch error, falling back to legacy messages endpoint")
      }

      if (summaryOnly) {
        // For summary view, always return from conversation endpoint (success or empty).
        // Never fall through to the legacy /messages/ endpoint — it is a per-message
        // endpoint that is slow and unrelated to conversation summaries.
        const whatsappMessages = includeWhatsapp ? await fetchRecentWhatsapp(token, limit) : null
        const summaryData = {
          messages: withUtcTimes([...appChatMessages, ...(whatsappMessages || [])]),
          app_ok: summaryConversationFetchSucceeded,
          whatsapp_ok: whatsappMessages !== null,
          count: appChatMessages.length,
          total_count: appChatMessages.length,
          limit: Number(limit),
          offset: Number(offset),
          has_more: false,
          source: "conversation_summary",
        }
        if (summaryConversationFetchSucceeded && (!includeWhatsapp || whatsappMessages)) {
          // Cache successful responses
          rememberResponse(cacheKey, summaryData)
        }
        return NextResponse.json(summaryData)
      }
    }

    let apiUrl = `${API_BASE_URL}/messages/?limit=${limit}&offset=${offset}`
    // The WhatsApp log stores numbers without "+"
    if (wa_id) apiUrl += `&wa_id=${encodeURIComponent(contactKey(wa_id))}`
    if (order_id) apiUrl += `&order_id=${order_id}`
    if (message_type) apiUrl += `&message_type=${message_type}`
    if (is_order) apiUrl += `&is_order=${is_order}`

    console.log("📨 Fetching messages from:", apiUrl)

    // Add timeout and better error handling
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), config.api.timeout)

    const response = await fetch(apiUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      signal: controller.signal,
    })

    clearTimeout(timeoutId)
    const responseText = await response.text()
    console.log("📨 Messages API Response:", response.status, responseText.substring(0, 200) + "...")

    if (response.ok) {
      let data
      try {
        data = JSON.parse(responseText)
        console.log("✅ Messages fetched successfully:", data.messages?.length || 0, "messages")
      } catch (e) {
        console.log("⚠️ Messages response is not JSON, using empty array")
        data = { messages: [], count: 0 }
      }
      const legacyMessages = (Array.isArray(data.messages) ? data.messages : []).map(withDirection)
      const strictLegacyMessages = wa_id
        ? legacyMessages.filter((m: any) => contactKey(m?.wa_id) === requestedWaIdNormalized)
        : legacyMessages

      let responseData = data

      if (appChatMessages.length > 0) {
        const merged = [...strictLegacyMessages, ...appChatMessages]
        // A reply sent from the dashboard is saved both in the WhatsApp log and in the app chat,
        // with different ids and slightly different times. Treat the same direction + text
        // within two minutes as one message.
        const DUPLICATE_WINDOW_MS = 2 * 60 * 1000
        const kept: any[] = []
        const deduped = merged.filter((m: any) => {
          const body = String(m.body || "").trim()
          const at = new Date(m.created_at).getTime()
          const isDuplicate = kept.some((k) =>
            contactKey(k.wa_id) === contactKey(m.wa_id) &&
            k.direction === m.direction &&
            String(k.body || "").trim() === body &&
            (k.id === m.id || Math.abs(new Date(k.created_at).getTime() - at) <= DUPLICATE_WINDOW_MS)
          )
          if (isDuplicate) return false
          kept.push(m)
          return true
        })

        const bestNameByWaId = new Map<string, string>()
        for (const message of deduped) {
          const waId = message?.wa_id
          const profileName = message?.profile_name
          if (!waId || isWeakCustomerName(profileName)) continue
          if (!bestNameByWaId.has(waId)) {
            bestNameByWaId.set(waId, profileName)
          }
        }

        const normalizedMessages = deduped.map((message: any) => {
          if (!isWeakCustomerName(message?.profile_name)) return message
          const bestName = bestNameByWaId.get(message?.wa_id)
          if (!bestName) return message
          return {
            ...message,
            profile_name: bestName,
          }
        })

        normalizedMessages.sort((a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
        responseData = {
          ...data,
          messages: normalizedMessages,
          count: normalizedMessages.length,
          source: "merged",
        }
      } else if (wa_id) {
        responseData = {
          ...data,
          messages: strictLegacyMessages,
          count: strictLegacyMessages.length,
        }
      }

      responseData = withUtcTimes(responseData)
      rememberResponse(cacheKey, responseData)
      return NextResponse.json(responseData)
    } else {
      if (appChatMessages.length > 0) {
        const fallbackData = {
          messages: withUtcTimes(appChatMessages),
          count: appChatMessages.length,
          total_count: appChatMessages.length,
          limit: Number(limit),
          offset: Number(offset),
          has_more: false,
          source: "app_chat_fallback",
        }
        rememberResponse(cacheKey, fallbackData)
        return NextResponse.json(fallbackData)
      }
      const cached = messageResponseCache.get(cacheKey)
      if (cached && Date.now() - cached.at <= MESSAGE_CACHE_TTL_MS) {
        return NextResponse.json(cached.data)
      }
      console.error("❌ Messages API Error:", response.status, responseText)
      return NextResponse.json(
        {
          error: "Failed to fetch messages",
          details: responseText,
          status: response.status,
        },
        { status: response.status },
      )
    }
  } catch (error) {
    console.error("💥 Messages fetch error:", error)

    const cached = messageResponseCache.get(cacheKey)
    if (cached && Date.now() - cached.at <= MESSAGE_CACHE_TTL_MS) {
      return NextResponse.json(cached.data)
    }
    
    // Check if it's a connection error
    const isConnectionError = error instanceof Error && (
      error.message.includes('ECONNREFUSED') ||
      error.message.includes('ENOTFOUND') ||
      error.message.includes('ETIMEDOUT') ||
      error.message.includes('fetch failed') ||
      error.name === 'AbortError'
    )

    return NextResponse.json(
      {
        error: isConnectionError ? "Cannot connect to backend server" : "Failed to fetch messages",
        details: error instanceof Error ? error.message : "Unknown error",
        connectionError: isConnectionError,
        backendUrl: API_BASE_URL,
      },
      { status: isConnectionError ? 503 : 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const authorization = request.headers.get("authorization")

    if (!authorization) {
      return NextResponse.json({ error: "Authorization header required" }, { status: 401 })
    }

    const token = authorization.replace("Bearer ", "")
    const { phone_number, customer_name, message, order_id } = await request.json()

    if (!phone_number || !message) {
      return NextResponse.json({ error: "Phone number and message are required" }, { status: 400 })
    }

    let appChatSuccess = false
    let appChatData: any = null

    // Keep WhatsApp active while allowing in-app support thread replies.
    {
      const appChatController = new AbortController()
      const appChatTimeoutId = setTimeout(() => appChatController.abort(), config.api.timeout)
      try {
        const appChatResponse = await fetch(`${API_BASE_URL}/api/chat/messages`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            user_id: phone_number,
            user_name: customer_name || null,
            message,
            message_type: "text",
            order_id: order_id ?? null,
            is_from_customer: false,
          }),
          signal: appChatController.signal,
        })
        clearTimeout(appChatTimeoutId)

        if (appChatResponse.ok) {
          appChatData = await appChatResponse.json()
          appChatSuccess = true
        }
      } catch (e) {
        clearTimeout(appChatTimeoutId)
      }
    }

    // Customers who signed up with email have no WhatsApp number: the app chat is the only way.
    if (!isPhoneNumber(phone_number)) {
      return appChatSuccess
        ? NextResponse.json({ success: true, source: "app_chat_only", app_chat: true, app_chat_message: appChatData })
        : NextResponse.json({ error: "The message could not be sent. Please try again." }, { status: 502 })
    }

    console.log("📤 Sending message to:", phone_number, "Message:", message.substring(0, 50) + "...")

    // Add timeout and better error handling
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), config.api.timeout)

    const response = await fetch(`${API_BASE_URL}/messages/send`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        phone_number,
        message,
      }),
      signal: controller.signal,
    })

    clearTimeout(timeoutId)
    const responseText = await response.text()
    console.log("📤 Send message response:", response.status, responseText)

    if (response.ok) {
      let data
      try {
        data = JSON.parse(responseText)
        console.log("✅ Message sent successfully")
      } catch (e) {
        data = { success: true, message: "Message sent successfully" }
      }
      return NextResponse.json({
        ...data,
        app_chat: appChatSuccess,
        app_chat_message: appChatData,
      })
    } else {
      if (appChatSuccess) {
        return NextResponse.json({
          success: true,
          source: "app_chat_only",
          message: appChatData,
          warning: "WhatsApp send failed, but in-app chat message was saved",
        })
      }
      console.error("❌ Send message error:", response.status, responseText)
      return NextResponse.json(
        {
          error: "Failed to send message",
          details: responseText,
          status: response.status,
        },
        { status: response.status },
      )
    }
  } catch (error) {
    console.error("💥 Send message error:", error)
    
    // Check if it's a connection error
    const isConnectionError = error instanceof Error && (
      error.message.includes('ECONNREFUSED') ||
      error.message.includes('ENOTFOUND') ||
      error.message.includes('ETIMEDOUT') ||
      error.message.includes('fetch failed') ||
      error.name === 'AbortError'
    )

    return NextResponse.json(
      {
        error: isConnectionError ? "Cannot connect to backend server" : "Failed to send message",
        details: error instanceof Error ? error.message : "Unknown error",
        connectionError: isConnectionError,
        backendUrl: API_BASE_URL,
      },
      { status: isConnectionError ? 503 : 500 }
    )
  }
}
