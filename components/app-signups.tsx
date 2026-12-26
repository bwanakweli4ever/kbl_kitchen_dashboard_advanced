"use client"

import { useCallback, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { kitchenFetch } from "@/lib/kitchen-session"
import { signupDetail, type SignupPage } from "@/lib/app-signups"

/** The newest people who made an account in the app. */
export function AppSignups() {
  const [page, setPage] = useState<SignupPage | null>(null)
  const [error, setError] = useState("")

  const load = useCallback(async () => {
    setError("")
    try {
      setPage(await kitchenFetch<SignupPage>("/api/app-signups?limit=100"))
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  useEffect(() => void load(), [load])

  return (
    <section className="max-w-3xl rounded-[14px] border border-[#DDE4DE] bg-white p-4">
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="text-lg font-extrabold">New app users</h2>
        {page && page.count > 0 && <p className="text-[#5B675F]">{page.count} since this page was added</p>}
        <Button type="button" variant="outline" className="ml-auto" onClick={load}>Refresh</Button>
      </div>
      {error && <p role="alert" className="mb-2 font-semibold text-red-700">{error}</p>}
      {page?.count === 0 && <p className="text-[#5B675F]">Nobody yet. New signups show up here from now on.</p>}
      <ul className="divide-y">
        {page?.signups.map((signup) => (
          <li key={signup.id} className="flex flex-wrap items-baseline gap-x-3 py-3">
            <span className="font-bold">{signup.name || "No name yet"}</span>
            <span className="text-[#5B675F]">Signed up {signupDetail(signup)}</span>
            <time dateTime={signup.completed_at} className="ml-auto text-sm text-[#5B675F]">
              {new Date(signup.completed_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
            </time>
          </li>
        ))}
      </ul>
      {page && page.count > page.signups.length && <p className="pt-2 text-sm text-[#5B675F]">The newest {page.signups.length} are shown.</p>}
    </section>
  )
}
