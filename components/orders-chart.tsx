"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { RefreshCw } from "lucide-react"
import { dayKey } from "@/lib/time"

type SaleOrder = { id: number; status: string; food_total: number | string | null; created_at: string }

const PAGE_SIZE = 200
const MAX_PAGES = 10
const RANGES = [7, 30] as const

const money = (amount: number) => `${Math.round(amount).toLocaleString("en-US")} RWF`
const plural = (count: number) => `${count} ${count === 1 ? "order" : "orders"}`

function startOfDay(daysAgo: number) {
  const date = new Date()
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() - daysAgo)
  return date
}

export function OrdersChart({ token }: { token: string | null }) {
  const [days, setDays] = useState<(typeof RANGES)[number]>(7)
  const [orders, setOrders] = useState<SaleOrder[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const requestRef = useRef(0)

  const load = useCallback(async () => {
    if (!token) return
    const request = ++requestRef.current
    setLoading(true)
    setError(null)
    try {
      const since = startOfDay(days - 1)
      const found = new Map<number, SaleOrder>()
      // Orders come newest first: read pages until one goes back further than the range.
      for (let page = 0; ; page++) {
        if (page === MAX_PAGES) throw new Error("Too many orders to add up")
        const response = await fetch(`/api/orders?limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const batch: SaleOrder[] = (await response.json()).orders || []
        batch.forEach((order) => found.set(order.id, order))
        if (batch.length < PAGE_SIZE || new Date(batch[batch.length - 1].created_at) < since) break
      }
      if (request !== requestRef.current) return
      setOrders([...found.values()].filter((order) => new Date(order.created_at) >= since))
    } catch (loadError) {
      if (request !== requestRef.current) return
      console.error("Sales report error:", loadError)
      // Never leave another range's numbers on screen as if they were the answer.
      setOrders(null)
      setError("The sales could not be loaded. Check the connection and press Refresh.")
    } finally {
      if (request === requestRef.current) setLoading(false)
    }
  }, [token, days])

  useEffect(() => {
    void load()
  }, [load])

  const report = useMemo(() => {
    if (!orders) return null
    const byDay = new Map<string, { date: Date; count: number; sales: number }>()
    for (let ago = 0; ago < days; ago++) {
      const date = startOfDay(ago)
      byDay.set(dayKey(date), { date, count: 0, sales: 0 })
    }
    const byHour = new Array(24).fill(0) as number[]
    const delivered = orders.filter((order) => (order.status || "").toLowerCase() === "delivered")
    for (const order of delivered) {
      const at = new Date(order.created_at)
      const day = byDay.get(dayKey(at))
      if (!day) continue
      day.count++
      day.sales += Number(order.food_total) || 0
      byHour[at.getHours()]++
    }
    const rows = [...byDay.values()]
    const count = rows.reduce((sum, day) => sum + day.count, 0)
    const sales = rows.reduce((sum, day) => sum + day.sales, 0)
    const best = rows.reduce((top, day) => (day.sales > top.sales ? day : top), rows[0])
    const hour = byHour.indexOf(Math.max(...byHour))
    return {
      rows,
      count,
      sales,
      best: best.sales > 0 ? best : null,
      hour: count > 0 ? hour : null,
      hourCount: byHour[hour],
      open: orders.filter((order) => !["delivered", "cancelled"].includes((order.status || "").toLowerCase())).length,
      cancelled: orders.filter((order) => (order.status || "").toLowerCase() === "cancelled").length,
      highest: Math.max(1, ...rows.map((day) => day.sales)),
    }
  }, [orders, days])

  const dayLabel = (date: Date) => date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })
  const twoDigits = (hour: number) => `${String(hour % 24).padStart(2, "0")}:00`
  const tile = "rounded-xl border border-[#DDE4DE] bg-white p-4"

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h2 className="text-[26px] font-extrabold">Sales reports</h2>
          <p className="text-[#4A5A50]">Delivered orders, by the day the customer ordered</p>
        </div>
        <div role="group" aria-label="Period" className="flex gap-2">
          {RANGES.map((range) => (
            <Button
              key={range}
              type="button"
              variant="outline"
              aria-pressed={days === range}
              className={`min-h-[44px] ${days === range ? "border-green-700 bg-green-100 font-bold text-green-900" : "bg-white"}`}
              onClick={() => {
                if (range === days) return
                setOrders(null)
                setDays(range)
              }}
            >
              Last {range} days
            </Button>
          ))}
        </div>
        <Button type="button" variant="outline" className="min-h-[44px] gap-2 bg-white" disabled={loading} onClick={() => void load()}>
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4 font-semibold text-red-800">
          {error}
        </div>
      )}
      {!report && !error && <p className="py-16 text-center text-[#4A5A50]">Adding up the sales…</p>}

      {report && (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className={tile}>
              <dt className="text-sm font-semibold text-[#4A5A50]">Sales</dt>
              <dd className="text-2xl font-extrabold text-green-700">{money(report.sales)}</dd>
            </div>
            <div className={tile}>
              <dt className="text-sm font-semibold text-[#4A5A50]">Delivered orders</dt>
              <dd className="text-2xl font-extrabold">{report.count}</dd>
            </div>
            <div className={tile}>
              <dt className="text-sm font-semibold text-[#4A5A50]">Average order</dt>
              <dd className="text-2xl font-extrabold">{report.count ? money(report.sales / report.count) : "–"}</dd>
            </div>
            <div className={tile}>
              <dt className="text-sm font-semibold text-[#4A5A50]">Busiest hour</dt>
              <dd className="text-2xl font-extrabold">
                {report.hour === null ? "–" : `${twoDigits(report.hour)}–${twoDigits(report.hour + 1)}`}
              </dd>
              {report.hour !== null && <dd className="text-sm text-[#4A5A50]">{plural(report.hourCount)}</dd>}
            </div>
          </dl>

          <p className="text-[15px] text-[#4A5A50]">
            {report.best && (
              <>
                Best day: <b className="text-[#13201A]">{dayLabel(report.best.date)}</b>, {money(report.best.sales)}.{" "}
              </>
            )}
            Not counted: {report.open} still open, {report.cancelled} cancelled.
          </p>

          <ul className="divide-y divide-[#DDE4DE] rounded-xl border border-[#DDE4DE] bg-white px-4">
            {report.rows.map((day, index) => (
              <li key={dayKey(day.date)} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
                <span className="w-28 font-semibold">{index === 0 ? "Today" : dayLabel(day.date)}</span>
                <span className="w-20 text-[15px] text-[#4A5A50]">{plural(day.count)}</span>
                <span aria-hidden="true" className="hidden h-3 flex-1 overflow-hidden rounded-full bg-[#EEF2EE] sm:block">
                  <span className="block h-full rounded-full bg-green-700" style={{ width: `${(day.sales / report.highest) * 100}%` }} />
                </span>
                <span className="ml-auto text-right font-bold sm:w-32">{money(day.sales)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
