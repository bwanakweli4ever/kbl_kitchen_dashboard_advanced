"use client"

import { useEffect, useRef, useState } from "react"

// Fired on window whenever the backend reports a new/changed WhatsApp message,
// so open chat windows and the Messages screen can reload immediately.
export const MESSAGE_CHANGED_EVENT = "kbl:message-changed"

// Fired on window when someone signed up in the app, and when the live connection comes back.
export const SIGNUP_EVENT = "kbl:signup"

type LiveEventsOptions = {
  token: string | null
  isActive: boolean
  onOrderChanged?: () => void
  onMessageChanged?: () => void
}

function parseSseChunk(
  chunk: string,
  onOrderChanged?: () => void,
  onMessageChanged?: () => void,
  onAlive?: () => void,
): void {
  const blocks = chunk.split("\n\n")
  for (const block of blocks) {
    if (!block.trim()) continue
    let eventName = ""

    for (const rawLine of block.split("\n")) {
      const line = rawLine.trim()
      if (!line) continue
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim()
      }
    }

    // Only these come from the backend itself; the proxy's "stream_retry" does not count.
    if (["connected", "heartbeat", "order_changed", "message_changed", "signup"].includes(eventName)) onAlive?.()

    if (eventName === "order_changed") {
      onOrderChanged?.()
    } else if (eventName === "message_changed") {
      onMessageChanged?.()
    } else if (eventName === "signup") {
      window.dispatchEvent(new Event(SIGNUP_EVENT))
    }
  }
}

// Shared, so the polling safety nets elsewhere can slow down while the live stream is working.
let liveEventsHealthy = false
export function isLiveEventsHealthy() {
  return liveEventsHealthy
}

export function useLiveEvents({ token, isActive, onOrderChanged, onMessageChanged }: LiveEventsOptions) {
  const [isConnected, setIsConnectedState] = useState(false)
  const setIsConnected = (value: boolean) => {
    liveEventsHealthy = value
    setIsConnectedState(value)
  }
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const stoppedRef = useRef(false)
  const onOrderChangedRef = useRef<typeof onOrderChanged>(onOrderChanged)
  const onMessageChangedRef = useRef<typeof onMessageChanged>(onMessageChanged)

  useEffect(() => {
    onOrderChangedRef.current = onOrderChanged
  }, [onOrderChanged])

  useEffect(() => {
    onMessageChangedRef.current = onMessageChanged
  }, [onMessageChanged])

  useEffect(() => {
    stoppedRef.current = false
    let abortController: AbortController | null = null
    let reconnectDelayMs = 2000
    const MIN_RECONNECT_MS = 2000
    const MAX_RECONNECT_MS = 30000
    const STABLE_CONNECTION_MS = 15000
    // The backend sends a heartbeat every 30 s. Longer silence means the connection is dead even
    // though the browser still shows it as open, so drop it and reconnect.
    const SILENCE_LIMIT_MS = 75000

    const clearReconnect = () => {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current)
        reconnectTimerRef.current = null
      }
    }

    const scheduleReconnect = () => {
      clearReconnect()
      reconnectTimerRef.current = setTimeout(() => {
        if (!stoppedRef.current) {
          void connect()
        }
      }, reconnectDelayMs)
      reconnectDelayMs = Math.min(reconnectDelayMs * 2, MAX_RECONNECT_MS)
    }

    const connect = async () => {
      if (!token || !isActive || stoppedRef.current) return

      const controller = new AbortController()
      abortController = controller
      let lastAliveAt = Date.now()
      const watchdog = setInterval(() => {
        if (Date.now() - lastAliveAt > SILENCE_LIMIT_MS) controller.abort()
      }, 10000)
      let wasConnected = false
      const onAlive = () => {
        lastAliveAt = Date.now()
        if (wasConnected) return
        wasConnected = true
        setIsConnected(true)
        // Catch up on anything that changed while the stream was down.
        onOrderChangedRef.current?.()
        onMessageChangedRef.current?.()
        window.dispatchEvent(new Event(SIGNUP_EVENT))
      }

      try {
        const response = await fetch("/api/events", {
          method: "GET",
          cache: "no-store",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          signal: controller.signal,
        })

        if (!response.ok || !response.body) {
          setIsConnected(false)
          scheduleReconnect()
          return
        }

        const connectedAt = Date.now()

        const reader = response.body.getReader()
        const decoder = new TextDecoder("utf-8")
        let buffer = ""

        while (!stoppedRef.current) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })

          const parts = buffer.split("\n\n")
          buffer = parts.pop() || ""

          for (const part of parts) {
            parseSseChunk(part + "\n\n", onOrderChangedRef.current, onMessageChangedRef.current, onAlive)
          }
        }

        // Reset to minimum reconnect delay only after a stable-lived stream.
        if (Date.now() - connectedAt >= STABLE_CONNECTION_MS) {
          reconnectDelayMs = MIN_RECONNECT_MS
        }

        setIsConnected(false)
        if (!stoppedRef.current) {
          scheduleReconnect()
        }
      } catch {
        setIsConnected(false)
        if (!stoppedRef.current) {
          scheduleReconnect()
        }
      } finally {
        clearInterval(watchdog)
      }
    }

    if (token && isActive) {
      void connect()
    }

    return () => {
      stoppedRef.current = true
      setIsConnected(false)
      clearReconnect()
      if (abortController) {
        abortController.abort()
      }
    }
  }, [token, isActive])

  return { isConnected }
}
