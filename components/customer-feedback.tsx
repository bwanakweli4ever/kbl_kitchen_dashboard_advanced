"use client"

import { useCallback, useEffect, useState } from "react"
import { Star } from "lucide-react"
import { Button } from "@/components/ui/button"

type Feedback = {
  id: number
  order_id: number
  rating: number
  comment: string | null
  created_at: string
  customer: string | null
  phone: string | null
  fidloy: "sent" | "waiting" | "failed"
}
type Page = { count: number; average: number | null; unhappy: number; feedback: Feedback[] }

const PAGE_SIZE = 50
const FIDLOY = { sent: "In Fidloy", waiting: "Not in Fidloy yet", failed: "Could not be sent to Fidloy" }

function Stars({ rating }: { rating: number }) {
  return (
    <span role="img" aria-label={`${rating} of 5 stars`} className="inline-flex">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} aria-hidden className={`h-5 w-5 ${n <= rating ? "fill-[#FDBA38] text-[#FDBA38]" : "text-[#B8C2BA]"}`} />
      ))}
    </span>
  )
}

export function CustomerFeedback() {
  const [page, setPage] = useState<Page | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")

  const load = useCallback(async (offset: number) => {
    setLoading(true)
    setError("")
    try {
      const response = await fetch(`/api/order-feedback?limit=${PAGE_SIZE}&offset=${offset}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("kitchen_token") ?? ""}` },
      })
      const result = await response.json()
      if (!response.ok) throw new Error(typeof result.detail === "string" ? result.detail : "Could not load the feedback")
      setPage((current) => {
        if (!offset || !current) return result
        const known = new Set(current.feedback.map((item) => item.id))
        return { ...result, feedback: [...current.feedback, ...result.feedback.filter((item: Feedback) => !known.has(item.id))] }
      })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => void load(0), [load])

  return (
    <section className="rounded-[14px] border border-[#DDE4DE] bg-white p-4">
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="text-lg font-extrabold">Customer feedback</h2>
        {page && page.count > 0 && (
          <p className="text-[#5B675F]">
            {page.average?.toFixed(1)} of 5 from {page.count} {page.count === 1 ? "order" : "orders"}
            {page.unhappy > 0 && ` · ${page.unhappy} unhappy (1 or 2 stars)`}
          </p>
        )}
        <Button type="button" variant="outline" className="ml-auto" disabled={loading} onClick={() => load(0)}>
          {loading ? "Loading…" : "Refresh"}
        </Button>
      </div>
      {error && <p role="alert" className="mb-2 font-semibold text-red-700">{error}</p>}
      {page?.count === 0 && <p className="text-[#5B675F]">No feedback yet. The app asks customers after an order is delivered.</p>}
      <ul className="divide-y">
        {page?.feedback.map((item) => (
          <li key={item.id} className="py-3">
            <div className="flex flex-wrap items-center gap-x-3">
              <Stars rating={item.rating} />
              <span className="font-bold">{item.customer || item.phone || "Customer"}</span>
              <span className="text-sm text-[#5B675F]">Order #{item.order_id}</span>
            </div>
            {item.comment && <p className="mt-1 whitespace-pre-line break-words">{item.comment}</p>}
            <div className="mt-1 text-sm text-[#5B675F]">
              {[new Date(item.created_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }), item.customer && item.phone, FIDLOY[item.fidloy]]
                .filter(Boolean)
                .join(" · ")}
            </div>
          </li>
        ))}
      </ul>
      {page && page.feedback.length < page.count && (
        <Button type="button" variant="outline" disabled={loading} onClick={() => load(page.feedback.length)}>
          Show more
        </Button>
      )}
    </section>
  )
}
