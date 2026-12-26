"use client"

import { contactKey } from "@/lib/contact"
import { useState, useEffect, useMemo, useCallback, useRef } from "react"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { MessageSquare, RefreshCw, User, Clock, Send, MessageCircle, Download } from "lucide-react"
import { ChatWidget } from "./chat-widget"
import { LoadMoreButton } from "./pagination/load-more"
import { config } from "@/lib/config"
import { MESSAGE_CHANGED_EVENT } from "@/hooks/use-live-events"

interface Message {
  id: number
  wa_id: string
  profile_name: string
  message_type: string
  body: string
  is_order: boolean
  created_at: string
  direction: "inbound" | "outbound"
}

interface MessagesViewProps {
  token: string | null
  /** The files hold customers' phone numbers, so only owners may save them */
  canExport: boolean
}

interface MessagesResponse {
  messages: Array<Record<string, any>>
  count: number
  total_count: number
  limit: number
  offset: number
  has_more: boolean
}

const PAGE_SIZE = 10

const digitsOf = (value?: string | null) => (value || "").replace(/[^\d]/g, "")

const isSupportAlias = (value?: string | null) => {
  const normalized = (value || "").trim().toLowerCase()
  if (!normalized) return false
  return ["kitchen support", "support", "customer support", "admin", "agent"].includes(normalized)
}

const isWeakCustomerName = (value?: string | null) => {
  const normalized = (value || "").trim().toLowerCase()
  return !normalized || normalized === "unknown customer" || normalized === "customer" || isSupportAlias(normalized)
}

const fallbackCustomerName = (waId?: string | null) => {
  return "Unknown Customer"
}

export function MessagesView({ token, canExport }: MessagesViewProps) {
  const [messages, setMessages] = useState<Message[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [totalCount, setTotalCount] = useState(0)
  const [currentPage, setCurrentPage] = useState(0)
  const [visibleConversationCount, setVisibleConversationCount] = useState(PAGE_SIZE)
  const [error, setError] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState("")
  const [filterType, setFilterType] = useState<string>("all")
  const [customerNameByWaId, setCustomerNameByWaId] = useState<Record<string, string>>({})

  const isFetchingRef = useRef(false)
  const requestIdRef = useRef(0)

  const resolveProfileName = useCallback(
    (rawMessage: Record<string, any>) => {
      const waId = String(rawMessage.wa_id || rawMessage.user_id || "")
      const normalizedWaId = contactKey(waId)
      const mappedCustomerName = normalizedWaId ? customerNameByWaId[normalizedWaId] : undefined
      const candidateNames = [
        rawMessage.profile_name,
        rawMessage.user_name,
        rawMessage.customer_name,
        mappedCustomerName,
      ]

      const preferredName = candidateNames.find((name) => {
        const trimmed = (name || "").trim()
        return trimmed.length > 0 && !isWeakCustomerName(trimmed)
      })

      return preferredName || mappedCustomerName || fallbackCustomerName(waId)
    },
    [customerNameByWaId],
  )

  useEffect(() => {
    if (!token) return

    const fetchCustomerNames = async () => {
      try {
        const response = await fetch(`/api/customers?limit=500&offset=0`, {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        })

        if (!response.ok) return
        const data = await response.json()
        const customers = Array.isArray(data?.customers) ? data.customers : []

        const mapping = customers.reduce((acc: Record<string, string>, customer: Record<string, any>) => {
          const waId = contactKey(String(customer.wa_id || customer.raw_wa_id || ""))
          const name = String(customer.profile_name || "").trim()
          if (waId && name && !isSupportAlias(name)) {
            acc[waId] = name
          }
          return acc
        }, {})

        setCustomerNameByWaId(mapping)
      } catch {
        // Non-blocking: message view still works without customer map.
      }
    }

    void fetchCustomerNames()
  }, [token])

  const fetchMessagesPage = useCallback(async (page: number, reset = false) => {
    if (!token || isFetchingRef.current) return

    const requestId = ++requestIdRef.current
    const offset = page * PAGE_SIZE

    try {
      isFetchingRef.current = true
      if (reset) {
        setLoading(true)
        setError(null)
      } else {
        setLoadingMore(true)
      }

      const params = new URLSearchParams()
      params.append("limit", String(PAGE_SIZE))
      params.append("offset", String(offset))
      const normalizedSearchWaId = digitsOf(searchTerm)
      if (normalizedSearchWaId.length >= 6) params.append("wa_id", normalizedSearchWaId)
      if (filterType !== "all") params.append("message_type", filterType)

      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 20000)

      const response = await (async () => {
        try {
          return await fetch(`/api/messages?${params.toString()}`, {
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            cache: "no-store",
            signal: controller.signal,
          })
        } finally {
          clearTimeout(timeoutId)
        }
      })()

      const data: MessagesResponse = await response.json().catch(() => ({
        messages: [],
        count: 0,
        total_count: 0,
        limit: PAGE_SIZE,
        offset,
        has_more: false,
      }))

      if (requestId !== requestIdRef.current) return

      if (response.ok) {
        const processedMessages = (data.messages || []).map((message: any, index: number) => ({
          id: message.id || offset + index + 1,
          wa_id: message.wa_id || "Unknown",
          profile_name: resolveProfileName(message),
          message_type: message.message_type || "text",
          body: message.body || "",
          is_order: message.is_order || false,
          created_at: message.created_at || new Date().toISOString(),
          direction: message.direction || (message.message_type === "sent" ? "outbound" : "inbound"),
        }))

        processedMessages.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())

        setMessages((prev) => {
          const merged = reset ? processedMessages : [...prev, ...processedMessages]
          const deduped = new Map<string, Message>()
          for (const message of merged) {
            const key = `${message.id}-${message.wa_id}-${message.created_at}-${message.direction}-${message.body}`
            deduped.set(key, message)
          }
          return Array.from(deduped.values()).sort(
            (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
          )
        })
        setHasMore(Boolean(data.has_more))
        setTotalCount(Number(data.total_count || 0))
        setCurrentPage(page)
        setError(null)
      } else if (response.status === 401) {
        setError("Authentication failed. Please log in again.")
        localStorage.removeItem("kitchen_token")
        window.location.reload()
      } else {
        setError((data as any)?.error || "Failed to fetch messages")
      }
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return
      console.error("Fetch messages error:", err)
      setError("Network error - check your connection")
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false)
        setLoadingMore(false)
      }
      isFetchingRef.current = false
    }
  }, [token, searchTerm, filterType, resolveProfileName])

  useEffect(() => {
    if (!token) return

    setMessages([])
    setHasMore(false)
    setCurrentPage(0)
    setTotalCount(0)
    setVisibleConversationCount(PAGE_SIZE)
    setError(null)

    const debounce = setTimeout(() => {
      void fetchMessagesPage(0, true)
    }, 250)

    return () => clearTimeout(debounce)
  }, [token, searchTerm, filterType, fetchMessagesPage])

  // Reload the first page as soon as the backend reports a new message.
  useEffect(() => {
    if (!token) return
    const onMessageChanged = () => void fetchMessagesPage(0, true)
    window.addEventListener(MESSAGE_CHANGED_EVENT, onMessageChanged)
    return () => window.removeEventListener(MESSAGE_CHANGED_EVENT, onMessageChanged)
  }, [token, fetchMessagesPage])

  const formatDate = (dateStr: string) => {
    try {
      return new Date(dateStr).toLocaleString()
    } catch {
      return "Invalid Date"
    }
  }

  const getMessageTypeColor = (type: string, isOrder: boolean) => {
    if (isOrder) return "bg-green-100 text-green-800"
    switch (type.toLowerCase()) {
      case "text":
        return "bg-blue-100 text-blue-800"
      case "image":
        return "bg-purple-100 text-purple-800"
      case "document":
        return "bg-yellow-100 text-yellow-800"
      default:
        return "bg-gray-100 text-gray-800"
    }
  }

  const getDirectionIcon = (direction: string) => {
    return direction === "outbound" ? <Send className="h-3 w-3" /> : <MessageCircle className="h-3 w-3" />
  }

  const exportToCSV = () => {
    const headers = [
      "Customer Name",
      "Phone Number",
      "Message Type",
      "Direction",
      "Message Content",
      "Is Order",
      "Date",
      "Time",
    ]

    const csvData = messages.map((message) => [
      message.profile_name,
      message.wa_id,
      message.message_type,
      message.direction,
      message.body.replace(/"/g, '""'),
      message.is_order ? "Yes" : "No",
      new Date(message.created_at).toLocaleDateString(),
      new Date(message.created_at).toLocaleTimeString(),
    ])

    const csvContent = [headers.join(","), ...csvData.map((row) => row.map((cell) => `"${cell}"`).join(","))].join("\n")

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
    const link = document.createElement("a")
    const url = URL.createObjectURL(blob)
    link.setAttribute("href", url)
    link.setAttribute("download", `messages_${new Date().toISOString().split("T")[0]}.csv`)
    link.style.visibility = "hidden"
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  const groupedMessages = useMemo(() => {
    return messages.reduce(
      (groups, message) => {
        const key = message.wa_id
        if (!groups[key]) {
          groups[key] = {
            customer: {
              wa_id: message.wa_id,
              profile_name: message.profile_name,
            },
            messages: [],
            lastMessage: message,
          }
        }

        if (isWeakCustomerName(groups[key].customer.profile_name) && !isWeakCustomerName(message.profile_name)) {
          groups[key].customer.profile_name = message.profile_name
        }

        groups[key].messages.push(message)

        if (new Date(message.created_at) > new Date(groups[key].lastMessage.created_at)) {
          groups[key].lastMessage = message
        }

        return groups
      },
      {} as Record<string, { customer: any; messages: Message[]; lastMessage: Message }>,
    )
  }, [messages])

  const conversationList = useMemo(() => {
    const baseList = Object.values(groupedMessages).sort(
      (a, b) => new Date(b.lastMessage.created_at).getTime() - new Date(a.lastMessage.created_at).getTime(),
    )
    const normalizedSearch = searchTerm.trim().toLowerCase()
    if (!normalizedSearch) return baseList
    const normalizedSearchDigits = digitsOf(searchTerm)
    return baseList.filter((conversation) => {
      const name = (conversation.customer.profile_name || "").toLowerCase()
      const wa = digitsOf(conversation.customer.wa_id)
      const waRaw = (conversation.customer.wa_id || "").toLowerCase()

      return (
        name.includes(normalizedSearch) ||
        waRaw.includes(normalizedSearch) ||
        (normalizedSearchDigits ? wa.includes(normalizedSearchDigits) : false)
      )
    })
  }, [groupedMessages, searchTerm])

  useEffect(() => {
    setVisibleConversationCount(PAGE_SIZE)
  }, [searchTerm, filterType, conversationList.length])

  const visibleConversationList = useMemo(() => {
    return conversationList.slice(0, visibleConversationCount)
  }, [conversationList, visibleConversationCount])

  const loadedCount = visibleConversationList.length

  if (loading && messages.length === 0) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <RefreshCw className="h-8 w-8 animate-spin mx-auto mb-2 text-green-500" />
          <p className="text-gray-600">Loading messages...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-[26px] font-extrabold">Messages</h2>
          <p className="text-gray-600">{loadedCount} of {conversationList.length} conversations loaded</p>
        </div>
        <div className="flex items-center gap-2">
          {canExport && (
            <Button onClick={exportToCSV} variant="outline" className="flex items-center gap-2 bg-transparent">
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
          )}
          <Button
            onClick={() => {
              setMessages([])
              void fetchMessagesPage(0, true)
            }}
            variant="outline"
            className="flex items-center gap-2 bg-transparent"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        </div>
      </div>

      <div className="flex gap-4 items-center">
        <div className="flex-1 max-w-md">
          <Input
            placeholder="Search by customer name or phone..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full"
          />
        </div>
        <div className="flex gap-2">
          <Button variant={filterType === "all" ? "default" : "outline"} onClick={() => setFilterType("all")} size="sm">
            All
          </Button>
          <Button
            variant={filterType === "text" ? "default" : "outline"}
            onClick={() => setFilterType("text")}
            size="sm"
          >
            Text
          </Button>
          <Button
            variant={filterType === "image" ? "default" : "outline"}
            onClick={() => setFilterType("image")}
            size="sm"
          >
            Images
          </Button>
        </div>
      </div>

      {error && <div className="p-4 bg-red-100 border border-red-300 rounded-lg text-red-700">{error}</div>}

      {conversationList.length === 0 && !loading && !error && (
        <div className="text-center py-12">
          <MessageSquare className="h-12 w-12 mx-auto mb-4 text-gray-400" />
          <h3 className="text-xl font-semibold text-gray-600 mb-2">No conversations found</h3>
          <p className="text-gray-500">Messages will appear here when available from the API</p>
        </div>
      )}

      <div className="space-y-4">
        {visibleConversationList.map((conversation) => (
          <Card key={conversation.customer.wa_id} className="shadow-sm hover:shadow-md transition-shadow">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-green-100 rounded-full flex items-center justify-center">
                    <User className="h-5 w-5 text-green-600" />
                  </div>
                  <div>
                    <div className="font-medium">{conversation.customer.profile_name}</div>
                    <div className="text-sm text-gray-500 flex items-center gap-1">
                      <Badge variant="outline" className="text-xs">
                        {conversation.customer.wa_id}
                      </Badge>
                      <span>•</span>
                      <span>{conversation.messages.length} messages</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge
                    className={getMessageTypeColor(
                      conversation.lastMessage.message_type,
                      conversation.lastMessage.is_order,
                    )}
                  >
                    {getDirectionIcon(conversation.lastMessage.direction)}
                    {conversation.lastMessage.is_order ? "Order" : conversation.lastMessage.message_type}
                  </Badge>
                  <ChatWidget
                    key={`chat-${conversation.customer.wa_id}`}
                    customerName={conversation.customer.profile_name}
                    phoneNumber={conversation.customer.wa_id}
                    token={token}
                    trigger={
                      <Button variant="outline" size="sm" className="flex items-center gap-1 bg-transparent">
                        <MessageSquare className="h-4 w-4" />
                        Chat
                      </Button>
                    }
                  />
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-3">
              <div className="bg-gray-50 p-3 rounded-lg">
                <div className="text-sm text-gray-600 mb-1">Last message:</div>
                <p className="text-sm text-gray-800 line-clamp-2">{conversation.lastMessage.body}</p>
              </div>

              <div className="flex items-center gap-2 text-xs text-gray-500">
                <Clock className="h-3 w-3" />
                <span>{formatDate(conversation.lastMessage.created_at)}</span>
                {conversation.lastMessage.is_order && (
                  <Badge variant="secondary" className="text-xs">
                    🍽️ Order Message
                  </Badge>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <LoadMoreButton
        onClick={() => setVisibleConversationCount((current) => current + PAGE_SIZE)}
        loading={loadingMore}
        hasMore={visibleConversationCount < conversationList.length}
        currentCount={loadedCount}
        totalCount={conversationList.length || totalCount || loadedCount}
        disabled={!!error}
      />
    </div>
  )
}
