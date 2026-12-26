"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { config } from "@/lib/config"
import { isLiveEventsHealthy } from "@/hooks/use-live-events"

const LIVE_HEALTHY_POLL_MS = 60000 // live stream up: once a minute is enough
const FALLBACK_TICK_MS = 5000 // how often we decide whether a poll is due

function isWeakCustomerName(value: string | null | undefined) {
  const normalized = (value || "").trim().toLowerCase()
  return !normalized || normalized === "unknown customer" || normalized === "customer"
}

const TIME_FIELDS = ["created_at", "updated_at", "customer_here_at", "rider_assigned_at", "delivered_at", "payment_received_at"]

// The server sends these times in UTC but without saying so ("2026-12-26T12:07:02"), and the browser
// would read them as Kigali time: a brand-new order then looks 2 hours old.
function withUtcTimes(order: any) {
  const fixed = { ...order }
  for (const field of TIME_FIELDS) {
    const value = fixed[field]
    if (typeof value === "string" && /T\d{2}:\d{2}/.test(value) && !/(Z|[+-]\d{2}:?\d{2})$/i.test(value)) fixed[field] = `${value}Z`
  }
  return fixed
}

function resolveOrderCustomerName(order: any) {
  const candidates = [order?.profile_name, order?.customer_name, order?.user_name, order?.name]
  const strong = candidates.find((name) => !isWeakCustomerName(name))
  return (strong || order?.profile_name || order?.customer_name || order?.user_name || "Unknown Customer").toString().trim()
}

export interface Order {
  id: number
  wa_id: string
  profile_name: string
  size: string
  quantity: number
  ingredients: string[]
  spice_level: string
  sauce: string
  food_total: number
  delivery_info: string
  delivery_latitude?: number | null
  delivery_longitude?: number | null
  delivery_address?: string | null
  status: string
  items: string
  drinks: string
  order_source: string
  preset_name?: string | null
  customer_total_orders: number
  created_at: string
  updated_at: string
  payment_method?: string
  payment_status?: string
  payment_received_at?: string
  rider_name?: string | null
  rider_phone?: string | null
  rider_assigned_at?: string | null
  delivered_at?: string | null
  delivery_comment?: string | null
  pickup_type?: string | null
  customer_here_at?: string | null
  scheduled_delivery_at?: string | null
  coupon_code?: string | null
  coupon_discount_amount?: number | null
  coupon_redeem_status?: string | null
  customer_phone_number?: string | null
  customer_email?: string | null
}

interface UseRealTimeOrdersProps {
  token: string | null
  isActive: boolean
  onNewOrder?: (order: Order) => void
  onOrderUpdate?: (order: Order) => void
}

export function useRealTimeOrders({
  token,
  isActive,
  onNewOrder,
  onOrderUpdate,
}: {
  token: string | null
  isActive: boolean
  onNewOrder?: (order: Order) => void
  onOrderUpdate?: (order: Order) => void
}) {
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [lastFetch, setLastFetch] = useState<Date | null>(null)
  const [isPolling, setIsPolling] = useState(false)
  // Why the board may be out of date, so staff are told instead of seeing a silent, empty board.
  const [problem, setProblem] = useState<"signin" | "offline" | null>(null)

  // Refs for tracking order changes
  const lastOrderIdsRef = useRef<Set<number>>(new Set())
  // Every order id already announced, so an order that drops out of a response and comes back
  // does not ring twice; and a flag so the very first order on an empty board still rings.
  const announcedOrderIdsRef = useRef<Set<number>>(new Set())
  const hasLoadedOrdersRef = useRef(false)
  const previousOrdersRef = useRef<Order[]>([])
  const customerHerePlayedRef = useRef<Set<number>>(new Set())
  const lastNetworkErrorLogAtRef = useRef(0)

  // Play "customer here" sound at kitchen when an order gets customer_here_at set
  const playCustomerHereSound = useCallback(() => {
    if (typeof window === "undefined") return
    try {
      const audio = new Audio("/sounds/here.wav")
      audio.volume = 1
      audio.play().catch((e) => console.warn("Kitchen here.wav play failed:", e))
    } catch (e) {
      console.warn("Kitchen here.wav error:", e)
    }
  }, [])

  // Smooth state update - only update if there are actual changes
  const setOrdersOptimized = useCallback((newOrders: Order[]) => {
    setOrders((prevOrders) => {
      // Only update if there are actual changes
      if (prevOrders.length !== newOrders.length) {
        return newOrders
      }
      
      // Deep comparison to check if data actually changed
      const hasChanges = prevOrders.some((prevOrder, index) => {
        const newOrder = newOrders[index]
        if (!newOrder) return true
        
        // Check only critical fields that affect display
        return (
          prevOrder.id !== newOrder.id ||
          prevOrder.status !== newOrder.status ||
          prevOrder.updated_at !== newOrder.updated_at ||
          prevOrder.food_total !== newOrder.food_total ||
          prevOrder.size !== newOrder.size ||
          prevOrder.quantity !== newOrder.quantity ||
          prevOrder.ingredients.length !== newOrder.ingredients.length ||
          prevOrder.items !== newOrder.items ||
          prevOrder.drinks !== newOrder.drinks ||
          prevOrder.order_source !== newOrder.order_source ||
          prevOrder.payment_status !== newOrder.payment_status ||
          prevOrder.payment_method !== newOrder.payment_method ||
          prevOrder.rider_name !== newOrder.rider_name ||
          prevOrder.rider_phone !== newOrder.rider_phone ||
          prevOrder.rider_assigned_at !== newOrder.rider_assigned_at ||
          prevOrder.delivered_at !== newOrder.delivered_at ||
          prevOrder.delivery_comment !== newOrder.delivery_comment ||
          prevOrder.coupon_code !== newOrder.coupon_code ||
          prevOrder.coupon_discount_amount !== newOrder.coupon_discount_amount ||
          prevOrder.coupon_redeem_status !== newOrder.coupon_redeem_status ||
          prevOrder.customer_here_at !== (newOrder as Order & { customer_here_at?: string | null }).customer_here_at
        )
      })
      
      return hasChanges ? newOrders : prevOrders
    })
  }, [])

  // Simple fetch function with smooth updates
  const fetchOrders = useCallback(async () => {
    if (!token || !isActive) {
      return
    }

    try {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 25000)

      const response = await (async () => {
        try {
          return await fetch(`/api/orders?limit=${config.dashboard.maxOrders}`, {
            cache: "no-store",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            signal: controller.signal,
          })
        } finally {
          clearTimeout(timeoutId)
        }
      })()

      if (response.ok) {
        setProblem(null)
        const data = await response.json()

        // Handle the correct API response format
        let ordersArray = []
        if (data.orders && Array.isArray(data.orders)) {
          ordersArray = data.orders
        } else if (Array.isArray(data)) {
          ordersArray = data
        } else {
          setOrdersOptimized([])
          return
        }
        
        if (ordersArray.length > 0) {
          const normalizedOrders = ordersArray.map((order: any) => ({
            ...withUtcTimes(order),
            profile_name: resolveOrderCustomerName(order),
          }))

          const bestNameByWaId = new Map<string, string>()
          for (const order of normalizedOrders) {
            const waId = (order?.wa_id || "").toString()
            if (!waId || isWeakCustomerName(order?.profile_name)) continue
            if (!bestNameByWaId.has(waId)) bestNameByWaId.set(waId, order.profile_name)
          }

          const nameNormalizedOrders = normalizedOrders.map((order: any) => {
            if (!isWeakCustomerName(order?.profile_name)) return order
            const bestName = bestNameByWaId.get((order?.wa_id || "").toString())
            return bestName ? { ...order, profile_name: bestName } : order
          })

          // Filter for active orders and sort by completeness and creation time
          const activeOrders = nameNormalizedOrders
            .filter((order: Order) => {
              const isActive = order.status && 
                !['delivered', 'cancelled'].includes(order.status.toLowerCase())
              return isActive
            })
            .sort((a: Order, b: Order) => {
              // First, sort by completeness (complete orders first)
              const aHasItems = a.items && a.items !== 'null' && a.items !== 'undefined'
              const bHasItems = b.items && b.items !== 'null' && b.items !== 'undefined'
              
              if (aHasItems && !bHasItems) return -1
              if (!aHasItems && bHasItems) return 1
              
              // Then by creation time (newest first)
              return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
            })

          // Check for new orders
          const currentOrderIds = new Set<number>(activeOrders.map((order: Order) => order.id))
          const previousOrderIds = lastOrderIdsRef.current

          if (!hasLoadedOrdersRef.current) {
            // First load: everything already on the board counts as seen.
            currentOrderIds.forEach((id) => announcedOrderIdsRef.current.add(id))
            hasLoadedOrdersRef.current = true
          } else {
            const newOrderIds = Array.from(currentOrderIds).filter(
              (id: number) => !previousOrderIds.has(id) && !announcedOrderIdsRef.current.has(id),
            )
            newOrderIds.forEach((id) => announcedOrderIdsRef.current.add(id))
            if (newOrderIds.length > 0) {
              const newOrders = activeOrders.filter((order: Order) => newOrderIds.includes(order.id))
              newOrders.forEach((order: Order) => onNewOrder?.(order))
            }

            // Check for status updates (smooth updates without visual changes)
            activeOrders.forEach((order: Order) => {
              const previousOrder = previousOrdersRef.current.find((o) => o.id === order.id)
              if (previousOrder && previousOrder.status !== order.status) {
                onOrderUpdate?.(order)
              }
            })

            // Play "customer here" sound at kitchen when an order newly gets customer_here_at set (Drive & Pick)
            activeOrders.forEach((order: Order & { customer_here_at?: string | null }) => {
              if (!order.customer_here_at) return
              const prev = previousOrdersRef.current.find((o: Order & { customer_here_at?: string | null }) => o.id === order.id)
              const newlyHere = !prev?.customer_here_at
              if (newlyHere && !customerHerePlayedRef.current.has(order.id)) {
                customerHerePlayedRef.current.add(order.id)
                playCustomerHereSound()
              }
            })
          }

          lastOrderIdsRef.current = currentOrderIds
          previousOrdersRef.current = activeOrders

          // Use optimized setter to prevent unnecessary re-renders
          setOrdersOptimized(activeOrders)
          setLastFetch(new Date())
        } else {
          // A genuinely empty board. Remember it as loaded, so the next order rings.
          hasLoadedOrdersRef.current = true
          lastOrderIdsRef.current = new Set()
          previousOrdersRef.current = []
          setOrdersOptimized([])
          setLastFetch(new Date())
        }
      } else {
        // Keep showing the last known orders; an error must never look like an empty board.
        console.error("Failed to fetch orders:", response.status, response.statusText)
        setProblem(response.status === 401 || response.status === 403 ? "signin" : "offline")
      }
    } catch (err) {
      setProblem("offline")
      const now = Date.now()
      const errName = (err as { name?: string })?.name
      // Network fetch failures can happen during transient backend reconnects.
      // Log at most once every 30s to avoid flooding the console.
      if (errName !== "AbortError" && now - lastNetworkErrorLogAtRef.current > 30000) {
        console.error("Fetch error:", err)
        lastNetworkErrorLogAtRef.current = now
      }
      // Don't clear orders on error, just keep existing ones
    } finally {
      // Always set loading to false after fetch
      setLoading(false)
    }
  }, [token, isActive, onNewOrder, onOrderUpdate, setOrdersOptimized])

  // Refs for stable polling state
  const lastPollTimeRef = useRef(0)
  const pollingActiveRef = useRef(false)
  const consecutiveErrorsRef = useRef(0)
  const intervalRef = useRef<NodeJS.Timeout | null>(null)
  const pendingRefreshRef = useRef(false)

  const POLL_DEBOUNCE = 10000 // Minimum 10 seconds between polls
  const MAX_POLL_INTERVAL = 60000 // Maximum 1 minute between polls
  
  // Stable polling function using refs
  const pollOrders = useCallback(async () => {
    if (!isActive || !token || pollingActiveRef.current) {
      return
    }

    const now = Date.now()
    
    // Skip if too soon since last poll
    if (now - lastPollTimeRef.current < POLL_DEBOUNCE) {
      return
    }
    
    try {
      pollingActiveRef.current = true
      setIsPolling(true)
      await fetchOrders()
      lastPollTimeRef.current = now
      consecutiveErrorsRef.current = 0 // Reset error count on success
    } catch (error) {
      console.error("Polling error:", error)
      consecutiveErrorsRef.current += 1
    } finally {
      setIsPolling(false)
      pollingActiveRef.current = false
    }
    // A live-event refresh arrived while this poll was running: run it now instead of dropping it.
    if (pendingRefreshRef.current) {
      pendingRefreshRef.current = false
      lastPollTimeRef.current = Date.now()
      await fetchOrders()
    }
  }, [isActive, token, fetchOrders])
  
  useEffect(() => {
    if (!isActive || !token) {
      pollingActiveRef.current = false
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
      return
    }

    // Initial fetch
    pollOrders()

    // Dynamic polling interval based on errors
    const getPollInterval = () => {
      if (consecutiveErrorsRef.current > 3) {
        return MAX_POLL_INTERVAL // Slow down on repeated errors
      }
      return config.dashboard.pollInterval
    }

    // Safety-net polling. Live events refresh the board within seconds, so while that stream is
    // healthy only check once a minute; poll faster only when it is down. This keeps the small
    // server quiet without missing orders.
    let lastPollAt = Date.now()
    intervalRef.current = setInterval(() => {
      const sinceLast = Date.now() - lastPollAt
      const wanted = isLiveEventsHealthy() ? LIVE_HEALTHY_POLL_MS : getPollInterval()
      if (sinceLast + 1000 < wanted) return
      lastPollAt = Date.now()
      void pollOrders()
    }, FALLBACK_TICK_MS)

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
      pollingActiveRef.current = false
    }
  }, [isActive, token, pollOrders])

  // Manual refresh with debouncing.
  // silent = true (live events) updates the board in place without the full-screen "Loading orders…" state.
  const refreshOrders = useCallback(async (force: boolean = false, silent: boolean = false) => {
    if (!token) return
    if (pollingActiveRef.current) {
      pendingRefreshRef.current = true
      return
    }

    const now = Date.now()
    if (!force && now - lastPollTimeRef.current < 3000) { // Minimum 3 seconds between manual refreshes (unless forced)
      console.log("Manual refresh skipped - too soon since last fetch")
      return
    }
    
    if (force) {
      console.log("🔄 Force refreshing orders (bypassing debounce)...")
    }
    
    if (!silent) setLoading(true) // Show loading for manual refresh only
    lastPollTimeRef.current = now
    await fetchOrders()
  }, [fetchOrders, token])

  return {
    orders,
    loading,
    lastFetch,
    isPolling,
    problem,
    refreshOrders,
  }
}
