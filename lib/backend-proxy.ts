import { type NextRequest, NextResponse } from "next/server"

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || "https://backend.kblbites.com"

/** Passes a call on to the backend, which decides what the sender may do. */
export async function forwardToBackend(request: NextRequest, path: string) {
  const authorization = request.headers.get("authorization")
  try {
    const response = await fetch(`${API_BASE_URL}${path}${request.nextUrl.search}`, {
      method: request.method,
      headers: { "Content-Type": "application/json", ...(authorization ? { Authorization: authorization } : {}) },
      body: request.method === "GET" ? undefined : await request.text(),
      cache: "no-store",
    })
    return NextResponse.json(await response.json(), { status: response.status })
  } catch (error) {
    console.error(`Backend call to ${path} failed:`, error)
    return NextResponse.json({ detail: "Could not reach the server" }, { status: 502 })
  }
}
