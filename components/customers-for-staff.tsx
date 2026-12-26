"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { kitchenFetch } from "@/lib/kitchen-session"

type Customer = { id: number; profile_name: string | null; total_orders: number; last_order_at: string }
type Page = { customers: Customer[]; total_count: number }

const LIMIT = 10000 // everyone, so that the search finds older customers too; the rows are tiny
const PER_PAGE = 25

/** Customers for staff: view only, because the backend gives them no contact details. */
export function CustomersForStaff() {
  const [page, setPage] = useState<Page | null>(null)
  const [search, setSearch] = useState("")
  const [pageNumber, setPageNumber] = useState(1)
  const topRef = useRef<HTMLElement>(null)
  const [error, setError] = useState("")

  const load = useCallback(async () => {
    setError("")
    try {
      setPage(await kitchenFetch<Page>(`/api/customers?limit=${LIMIT}`))
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  useEffect(() => void load(), [load])

  const wanted = search.trim().toLowerCase()
  const found = page?.customers.filter((customer) => (customer.profile_name ?? "").toLowerCase().includes(wanted))
  const pages = Math.max(1, Math.ceil((found?.length ?? 0) / PER_PAGE))
  const current = Math.min(pageNumber, pages) // after a refresh there can be fewer pages
  const start = (current - 1) * PER_PAGE
  const shown = found?.slice(start, start + PER_PAGE)

  const goTo = (number: number) => {
    setPageNumber(number)
    topRef.current?.scrollIntoView({ block: "start" })
  }

  return (
    <section ref={topRef} className="mb-28 max-w-3xl scroll-mt-40 rounded-[14px] border border-[#DDE4DE] bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="text-lg font-extrabold">Customers</h2>
        {page && <p className="text-[#5B675F]">{page.total_count} in total</p>}
        <Button type="button" variant="outline" className="ml-auto" onClick={load}>Refresh</Button>
      </div>
      <Input aria-label="Search by name" placeholder="Search by name" value={search} onChange={(e) => {
          setSearch(e.target.value)
          setPageNumber(1)
        }} className="h-11 text-base" />
      {error && <p role="alert" className="mt-3 font-semibold text-red-700">{error}</p>}
      {!page && !error && <p className="mt-3">Loading…</p>}
      {shown?.length === 0 && <p className="mt-3 text-[#5B675F]">No customers found.</p>}
      <ul className="mt-2 divide-y">
        {shown?.map((customer) => (
          <li key={customer.id} className="flex flex-wrap items-baseline gap-x-3 py-3">
            <span className="font-bold">{customer.profile_name || "No name yet"}</span>
            <span className="text-[#5B675F]">{customer.total_orders === 1 ? "1 order" : `${customer.total_orders} orders`}</span>
            {customer.total_orders > 0 && (
              <time dateTime={customer.last_order_at} className="ml-auto text-sm text-[#5B675F]">
                Last order {new Date(customer.last_order_at).toLocaleDateString([], { dateStyle: "medium" })}
              </time>
            )}
          </li>
        ))}
      </ul>
      {found && pages > 1 && (
        <nav aria-label="Customer pages" className="mt-3 flex flex-wrap items-center gap-3 border-t pt-4">
          <p aria-live="polite" className="text-[#5B675F]">
            {start + 1}–{Math.min(start + PER_PAGE, found.length)} of {found.length}
          </p>
          <div className="ml-auto flex items-center gap-3">
            <Button type="button" variant="outline" className="min-h-[44px]" disabled={current === 1} onClick={() => goTo(current - 1)}>Previous</Button>
            <span className="font-semibold">Page {current} of {pages}</span>
            <Button type="button" variant="outline" className="min-h-[44px]" disabled={current === pages} onClick={() => goTo(current + 1)}>Next</Button>
          </div>
        </nav>
      )}
    </section>
  )
}
