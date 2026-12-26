"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Pager, pageOf } from "@/components/pager"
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
  const shown = pageOf(found ?? [], pageNumber, PER_PAGE)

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
      {found?.length === 0 && <p className="mt-3 text-[#5B675F]">No customers found.</p>}
      <ul className="mt-2 divide-y">
        {shown.items.map((customer) => (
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
      {shown.pages > 1 && (
        <div className="mt-3 border-t pt-4">
          <Pager label="Customer pages" page={shown} onPage={goTo} />
        </div>
      )}
    </section>
  )
}
