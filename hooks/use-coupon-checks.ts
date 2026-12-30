import { useSyncExternalStore } from "react"
import { checkCoupon, type CouponCheck } from "@/lib/coupon-check"

type Checks = Record<number, CouponCheck | "loading">
type CheckedOrder = { id: number; payment_status?: string | null; coupon_redeem_status?: string | null }

const STORAGE_KEY = "kitchen_coupon_checks"
const KEEP_MS = 3 * 24 * 60 * 60 * 1000
const NONE: Checks = {}

let checks: Checks | null = null
const listeners = new Set<() => void>()
/** Orders asked about since the page was opened, each in the state it was in then. */
const asked = new Set<string>()

function readSaved(): Record<string, { check: CouponCheck; at: number }> {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}")
    return Object.fromEntries(Object.entries<any>(saved).filter(([, one]) => one?.check?.message && Date.now() - one.at < KEEP_MS))
  } catch {
    return {}
  }
}

function current(): Checks {
  checks ??= Object.fromEntries(Object.entries(readSaved()).map(([id, one]) => [id, one.check]))
  return checks
}

function show(orderId: number, check: CouponCheck | "loading") {
  checks = { ...current(), [orderId]: check }
  listeners.forEach((listener) => listener())
}

const stateOf = (order: CheckedOrder) => `${order.id}:${order.payment_status ?? ""}:${order.coupon_redeem_status ?? ""}`

/** Checks the coupon on an order and remembers the result, also after a refresh. quiet: keep showing the old result meanwhile. */
export async function runCouponCheck(order: CheckedOrder, token: string | null, quiet = false) {
  if (current()[order.id] === "loading") return
  asked.add(stateOf(order))
  if (!quiet) show(order.id, "loading")
  const check = await checkCoupon(order.id, token)
  if (check.verdict === "unknown") {
    if (!quiet) show(order.id, check)
    return
  }
  show(order.id, check)
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...readSaved(), [order.id]: { check, at: Date.now() } }))
  } catch {
    // Private window or full storage: the result is only kept until the refresh.
  }
}

/** A remembered result can be out of date, so it is checked again once after a refresh and when the order is paid. */
export function refreshCouponChecks(orders: CheckedOrder[], token: string | null) {
  if (!token) return
  for (const order of orders) {
    if (current()[order.id] && !asked.has(stateOf(order))) void runCouponCheck(order, token, true)
  }
}

export function useCouponChecks(): Checks {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    current,
    () => NONE,
  )
}
