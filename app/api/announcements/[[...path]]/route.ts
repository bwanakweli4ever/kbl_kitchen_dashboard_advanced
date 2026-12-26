import { type NextRequest, NextResponse } from "next/server"

export const runtime = "nodejs"

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || "https://backend.kblbites.com"

/** Passes the call on to the backend, which checks that the sender is staff. */
async function forward(request: NextRequest, context: { params: Promise<{ path?: string[] }> }) {
  const authorization = request.headers.get("authorization")
  if (!authorization) return NextResponse.json({ detail: "Please sign in again" }, { status: 401 })
  const { path = [] } = await context.params
  const target = ["/api/announcements", ...path.map(encodeURIComponent)].join("/") + request.nextUrl.search
  try {
    const response = await fetch(`${API_BASE_URL}${target}`, {
      method: request.method,
      headers: { Authorization: authorization, "Content-Type": "application/json" },
      body: request.method === "POST" ? await request.text() : undefined,
      cache: "no-store",
    })
    return NextResponse.json(await response.json(), { status: response.status })
  } catch (error) {
    console.error("Announcements call failed:", error)
    return NextResponse.json({ detail: "Could not reach the server" }, { status: 502 })
  }
}

export { forward as GET, forward as POST, forward as DELETE }
