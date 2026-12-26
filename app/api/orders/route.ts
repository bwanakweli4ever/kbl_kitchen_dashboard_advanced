import { type NextRequest, NextResponse } from "next/server"
import { config } from "@/lib/config"
import { withUtcTimes } from "@/lib/time"

// Force Node.js runtime to allow setInterval and other Node APIs
export const runtime = "nodejs"

// Very generous rate limiting for kitchen display
const requestTracker = new Map<string, { count: number; firstRequest: number }>()
const RATE_LIMIT_WINDOW = 300000 // 5 minutes
const MAX_REQUESTS_PER_WINDOW = 50 // Very generous

// Clean up old entries
setInterval(() => {
  const now = Date.now()
  for (const [key, data] of requestTracker.entries()) {
    if (now - data.firstRequest > RATE_LIMIT_WINDOW) {
      requestTracker.delete(key)
    }
  }
}, RATE_LIMIT_WINDOW)

export async function GET(request: NextRequest) {
  try {
    const authorization = request.headers.get("authorization")

    if (!authorization) {
      console.log("❌ No authorization header")
      return NextResponse.json({ orders: [], count: 0 }, { status: 401 })
    }

    const token = authorization.replace("Bearer ", "")
    const clientId = token

    // Track requests but be very generous
    const now = Date.now()
    const clientData = requestTracker.get(clientId)

    if (clientData) {
      if (now - clientData.firstRequest < RATE_LIMIT_WINDOW) {
        if (clientData.count >= MAX_REQUESTS_PER_WINDOW) {
          // Silently slow down instead of blocking
          await new Promise((resolve) => setTimeout(resolve, 2000))
        }
        clientData.count++
      } else {
        requestTracker.set(clientId, { count: 1, firstRequest: now })
      }
    } else {
      requestTracker.set(clientId, { count: 1, firstRequest: now })
    }

    // Robust URL parsing for both Node and Edge compatibility
    let parsedUrl: URL
    try {
      parsedUrl = new URL(request.url)
    } catch {
      // @ts-ignore - NextRequest has nextUrl in some runtimes
      parsedUrl = (request as any).nextUrl as URL
    }

    const limit = parsedUrl.searchParams.get("limit") || config.dashboard.maxOrders.toString()
    const offset = parsedUrl.searchParams.get("offset") || "0"
    const status = parsedUrl.searchParams.get("status")

    let apiUrl = `${config.api.baseUrl}/orders/?limit=${limit}&offset=${offset}`
    if (status) {
      apiUrl += `&status=${status}`
    }

    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), Math.max(12000, config.api.timeout))

    let response: Response
    try {
      response = await fetch(apiUrl, {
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

    if (response.ok) {
      const responseText = await response.text()

      let data
      try {
        data = JSON.parse(responseText)
      } catch (e) {
        return NextResponse.json({ error: "Orders are temporarily unavailable" }, { status: 503 })
      }

      // Ensure consistent response format
      const responseData = {
        orders: data.orders || data || [],
        count: data.count || (data.orders ? data.orders.length : Array.isArray(data) ? data.length : 0),
        total_count: data.total_count || data.count || 0,
      }

      return NextResponse.json(withUtcTimes(responseData))
    } else {
      if (response.status === 401 || response.status === 403) {
        return NextResponse.json({ error: "Please sign in again" }, { status: 401 })
      }
      // Report errors as errors: an empty list would blank the kitchen's board. The dashboard
      // keeps its last known orders on screen and tells staff they may be out of date.
      return NextResponse.json({ error: "Orders are temporarily unavailable" }, { status: 503 })
    }
  } catch (error) {
    if ((error as any)?.name === "AbortError") {
      console.warn("Orders upstream timeout")
    } else {
      console.error("API route error:", error)
    }

    return NextResponse.json({ error: "Orders are temporarily unavailable" }, { status: 503 })
  }
}
