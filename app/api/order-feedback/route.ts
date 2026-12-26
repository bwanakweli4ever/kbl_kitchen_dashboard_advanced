import { type NextRequest, NextResponse } from "next/server"

export const runtime = "nodejs"

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || "https://backend.kblbites.com"

/** Passes the call on to the backend, which checks that the reader is staff. */
export async function GET(request: NextRequest) {
  const authorization = request.headers.get("authorization")
  if (!authorization) return NextResponse.json({ detail: "Please sign in again" }, { status: 401 })
  try {
    const response = await fetch(`${API_BASE_URL}/api/order-feedback${request.nextUrl.search}`, {
      headers: { Authorization: authorization },
      cache: "no-store",
    })
    return NextResponse.json(await response.json(), { status: response.status })
  } catch (error) {
    console.error("Feedback call failed:", error)
    return NextResponse.json({ detail: "Could not reach the server" }, { status: 502 })
  }
}
