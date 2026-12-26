import { type NextRequest, NextResponse } from "next/server"
import { config } from "@/lib/config"

export async function POST(request: NextRequest) {
  try {
    // The backend only registers kitchen browsers for signed-in staff.
    const authorization = request.headers.get("authorization")
    if (!authorization) {
      return NextResponse.json({ error: "Authorization header required" }, { status: 401 })
    }

    const body = await request.json()

    const controller = new AbortController()
    const timeoutMs = Math.max(config.api.timeout, 30000)
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs)

    try {
      const response = await fetch(`${config.api.baseUrl}/api/device-tokens`, {
        method: "POST",
        headers: { Authorization: authorization, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      })
      clearTimeout(timeoutId)

      const text = await response.text()
      let data: unknown
      try { data = JSON.parse(text) } catch { data = { message: text } }

      return NextResponse.json(data, { status: response.status })
    } catch (fetchError) {
      clearTimeout(timeoutId)
      if (fetchError instanceof Error && fetchError.name === "AbortError") {
        return NextResponse.json({ error: "Request timeout" }, { status: 408 })
      }
      throw fetchError
    }
  } catch (error) {
    console.error("device-tokens proxy error:", error)
    return NextResponse.json({ error: "Proxy error" }, { status: 502 })
  }
}
