"use client"

import { useCallback, useEffect, useRef } from "react"
import { isLiveEventsHealthy } from "@/hooks/use-live-events"

const CHECK_EVERY_MS = 20000
// WhatsApp messages arrive through live events; this is only their safety net.
const WHATSAPP_EVERY_N_CHECKS = 3
const KBL_ORDER_NOTICES_NUMBER = "250792519179"

export type IncomingMessage = { waId: string; customerName: string; body: string; createdAt: string }

const digits = (value: unknown) => String(value || "").replace(/\D/g, "")
const text = (value: unknown) => String(value || "").trim()
const keyOf = (message: any) => `${digits(message.wa_id)}|${message.created_at}|${text(message.body)}`

function isWorthAlerting(message: any) {
  if (!message?.wa_id || message.direction !== "inbound" || message.is_order) return false
  const body = text(message.body)
  if (body.startsWith("🥪 New order from KBL Bites")) return false
  if (digits(message.wa_id) === KBL_ORDER_NOTICES_NUMBER && /order|add-ons/.test(body)) return false
  return true
}

/**
 * Finds new customer messages and reports each one once.
 * Two sources: the mobile app's chat (no live event exists, so it is checked regularly) and WhatsApp.
 */
export function useMessageWatcher({
  token,
  isActive,
  onMessage,
}: {
  token: string | null
  isActive: boolean
  onMessage: (message: IncomingMessage) => void
}) {
  const onMessageRef = useRef(onMessage)
  useEffect(() => {
    onMessageRef.current = onMessage
  }, [onMessage])

  const seenRef = useRef<Set<string>>(new Set())
  // Each source's first successful load is "already there" and must not alert.
  const primedRef = useRef({ app: false, whatsapp: false })
  const announcedRef = useRef<Map<string, number>>(new Map())
  const runningRef = useRef(false)
  const pendingRef = useRef(false)

  // The conversation list may not say who wrote the last message, so before alerting look it up
  // in the thread, which does. Throws when it can't be checked.
  const writtenByKitchen = useCallback(async (message: any, authToken: string) => {
    const response = await fetch(`/api/messages?limit=10&wa_id=${encodeURIComponent(message.wa_id)}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const thread: any[] = (await response.json())?.messages || []
    const same = thread.filter((m) => text(m.body) === text(message.body))
    const match = same.find((m) => m.created_at === message.created_at) || same[same.length - 1]
    return match?.direction === "outbound"
  }, [])

  const check = useCallback(
    async (includeWhatsapp: boolean): Promise<void> => {
      if (!token || !isActive) return
      if (runningRef.current) {
        pendingRef.current = pendingRef.current || includeWhatsapp
        return
      }
      runningRef.current = true
      try {
        const response = await fetch(`/api/messages?limit=20${includeWhatsapp ? "&whatsapp=1" : ""}`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (!response.ok) return
        const data = await response.json()
        const all: any[] = Array.isArray(data?.messages) ? data.messages : []

        for (const source of ["app", "whatsapp"] as const) {
          const loaded = source === "app" ? data.app_ok : data.whatsapp_ok
          if (!loaded) continue
          const messages = all
            .filter((m) => (m.channel === "whatsapp" ? "whatsapp" : "app") === source)
            .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())

          if (!primedRef.current[source]) {
            messages.forEach((m) => seenRef.current.add(keyOf(m)))
            primedRef.current[source] = true
            continue
          }

          for (const message of messages) {
            const key = keyOf(message)
            if (seenRef.current.has(key)) continue
            if (isWorthAlerting(message)) {
              // The same message can be stored in both places; announce it once.
              const contentKey = `${digits(message.wa_id)}|${text(message.body)}`
              const lastAnnounced = announcedRef.current.get(contentKey) || 0
              if (Date.now() - lastAnnounced > 2 * 60 * 1000) {
                try {
                  if (source === "app" && (await writtenByKitchen(message, token))) {
                    seenRef.current.add(key)
                    continue
                  }
                } catch {
                  continue // not marked as seen, so the next check tries again
                }
                announcedRef.current.set(contentKey, Date.now())
                onMessageRef.current({
                  waId: message.wa_id,
                  customerName: message.profile_name || "Customer",
                  body: text(message.body),
                  createdAt: message.created_at,
                })
              }
            }
            seenRef.current.add(key)
          }
        }
      } catch (error) {
        console.warn("Message check failed, will retry:", error)
      } finally {
        runningRef.current = false
        if (pendingRef.current) {
          pendingRef.current = false
          void check(true)
        }
      }
    },
    [token, isActive, writtenByKitchen],
  )

  useEffect(() => {
    if (!token || !isActive) return
    seenRef.current = new Set()
    primedRef.current = { app: false, whatsapp: false }
    announcedRef.current = new Map()
    void check(true)
    let count = 0
    const interval = setInterval(() => {
      count += 1
      void check(!isLiveEventsHealthy() || count % WHATSAPP_EVERY_N_CHECKS === 0)
    }, CHECK_EVERY_MS)
    return () => clearInterval(interval)
  }, [token, isActive, check])

  return check
}
