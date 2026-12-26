import { type NextRequest, NextResponse } from "next/server"
import { config } from "@/lib/config"
import { withUtcTimes } from "@/lib/time"

const API_BASE_URL = process.env.WHATSAPP_API_URL || config.api.baseUrl
const CUSTOMER_CACHE_TTL_MS = 2 * 60 * 1000
const customerResponseCache = new Map<string, { data: any; at: number }>()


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

    // The key includes the caller's token: staff must never get the owner's copy, which has contact details.
    cacheKey = `${token}|${limit}|${offset}`
    const cached = customerResponseCache.get(cacheKey)
    if (cached && Date.now() - cached.at <= CUSTOMER_CACHE_TTL_MS) {
      return NextResponse.json(cached.data)
    }

    const apiUrl = `${API_BASE_URL}/customers/?limit=${limit}&offset=${offset}`
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), Math.max(12000, config.api.timeout))

    const response = await fetch(apiUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      signal: controller.signal,
    })
    clearTimeout(timeoutId)

    const responseText = await response.text()

    if (response.ok) {
      let data
      try {
        data = withUtcTimes(JSON.parse(responseText))
      } catch (e) {
        data = { customers: [], count: 0 }
      }
      if (customerResponseCache.size >= 200) customerResponseCache.clear()
      customerResponseCache.set(cacheKey, { data, at: Date.now() })
      return NextResponse.json(data)
    } else {
      // An old copy helps when the backend is down, not when it refuses this person
      if (cached && response.status >= 500) {
        return NextResponse.json(cached.data)
      }
      return NextResponse.json(
        {
          error: "Failed to fetch customers",
          details: responseText,
        },
        { status: response.status },
      )
    }
  } catch (error) {
    console.error("Customers fetch error:", error)
    const cached = customerResponseCache.get(cacheKey)
    if (cached) {
      return NextResponse.json(cached.data)
    }
    return NextResponse.json({ error: "Failed to fetch customers" }, { status: 500 })
  }
}
