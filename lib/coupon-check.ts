export interface CouponCheck {
  /** "good": take the discount. "bad": do not. "unknown": it could not be checked. */
  verdict: "good" | "bad" | "unknown"
  message: string
  /** What the coupon takes off this order, in RWF. */
  discount: number
  endsOn?: string
}

const UNKNOWN: CouponCheck = { verdict: "unknown", message: "Could not check now. Try again.", discount: 0 }

/** Asks the server about the coupon on an order. Looking never uses the coupon up. */
export async function checkCoupon(orderId: number, token: string | null): Promise<CouponCheck> {
  try {
    const response = await fetch(`/api/orders/${orderId}/coupon-check`, {
      headers: { Authorization: `Bearer ${token ?? ""}` },
      cache: "no-store",
    })
    const data = await response.json()
    if (response.status === 401) return { ...UNKNOWN, message: "Sign in again to check." }
    if (!response.ok || typeof data?.state !== "string") return UNKNOWN
    return {
      verdict:
        data.state === "valid" || data.state === "used_here" ? "good" : data.state === "not_checked" ? "unknown" : "bad",
      message: data.message,
      discount: Number(data.discount_amount) || 0,
      endsOn: data.ends_on ?? undefined,
    }
  } catch {
    return UNKNOWN
  }
}
