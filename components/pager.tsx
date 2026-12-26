import { Button } from "@/components/ui/button"

/** Cuts a list into pages. The page can be too high after a refresh or a search; then the last one is used. */
export function pageOf<T>(items: T[], page: number, perPage: number) {
  const pages = Math.max(1, Math.ceil(items.length / perPage))
  const current = Math.min(page, pages)
  const start = (current - 1) * perPage
  return { items: items.slice(start, start + perPage), pages, current, start, total: items.length }
}

type PagerProps = {
  label: string
  page: Omit<ReturnType<typeof pageOf>, "items"> & { items: unknown[] }
  onPage: (page: number) => void
}

/** "1–25 of 634  Previous  Page 1 of 26  Next"; nothing when there is one page. */
export function Pager({ label, page, onPage }: PagerProps) {
  const { items, pages, current, start, total } = page
  if (pages === 1) return null
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-3">
      <p aria-live="polite" className="text-[#5B675F]">
        {start + 1}–{start + items.length} of {total}
      </p>
      <div className="ml-auto flex items-center gap-3">
        <Button type="button" variant="outline" className="min-h-[44px]" disabled={current === 1} onClick={() => onPage(current - 1)}>Previous</Button>
        <span className="font-semibold">Page {current} of {pages}</span>
        <Button type="button" variant="outline" className="min-h-[44px]" disabled={current === pages} onClick={() => onPage(current + 1)}>Next</Button>
      </div>
    </nav>
  )
}
