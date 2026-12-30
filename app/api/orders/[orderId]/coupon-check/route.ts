import { type NextRequest, NextResponse } from "next/server"
import { forwardToBackend } from "@/lib/backend-proxy"

export const runtime = "nodejs"

/** Is the coupon on this order good? Only looks, never uses it up: that happens when the order is paid. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params
  if (!/^\d+$/.test(orderId)) return NextResponse.json({ detail: "Invalid order ID" }, { status: 400 })
  return forwardToBackend(request, `/orders/${orderId}/coupon-check`)
}
