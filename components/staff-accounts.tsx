"use client"

import { useCallback, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { kitchenFetch, type Role } from "@/lib/kitchen-session"

type Account = {
  id: number
  name: string
  username: string
  role: Role
  active: boolean
  ready: boolean
  last_login_at: string | null
}

const ROLES: Record<Role, string> = {
  staff: "Staff: orders and messages",
  owner: "Owner: everything",
}
const EMPTY = { name: "", username: "", password: "", role: "staff" as Role }
const field = "mt-1 h-11 text-base"

function RoleSelect({ value, onChange, disabled }: { value: Role; onChange: (role: Role) => void; disabled?: boolean }) {
  return (
    <select
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as Role)}
      className="mt-1 h-11 w-full rounded-md border border-input bg-white px-3 text-base font-normal"
    >
      {Object.entries(ROLES).map(([role, label]) => (
        <option key={role} value={role}>{label}</option>
      ))}
    </select>
  )
}

/** Owners add the people who work here, and switch them off when they leave. */
export function StaffAccounts({ myId, onSignedOut }: { myId: number | null; onSignedOut: () => void }) {
  const [accounts, setAccounts] = useState<Account[] | null>(null)
  const [draft, setDraft] = useState(EMPTY)
  const [editing, setEditing] = useState<{ id: number; name: string; role: Role; password: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [done, setDone] = useState("")

  const load = useCallback(async () => {
    setAccounts((await kitchenFetch<{ accounts: Account[] }>("/api/auth/staff/accounts")).accounts)
  }, [])

  const run = useCallback(async (work: () => Promise<string>) => {
    setBusy(true)
    setError("")
    setDone("")
    try {
      setDone(await work())
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => void run(async () => (await load(), "")), [run, load])

  // Without an account of their own (shared API key) nobody can manage accounts.
  if (myId === null) {
    return (
      <section className="max-w-2xl rounded-[14px] border border-[#DDE4DE] bg-white p-4">
        <h2 className="text-lg font-extrabold">Staff accounts</h2>
        <p className="mt-1">You signed in with the shared API key. Sign in with your owner username to manage accounts.</p>
      </section>
    )
  }

  const change = (account: Account, body: Partial<Account> & { password?: string }, message: string) =>
    run(async () => {
      await kitchenFetch(`/api/auth/staff/accounts/${account.id}`, { method: "PATCH", body })
      setEditing(null)
      if (account.id === myId && (body.password || body.active === false || body.role === "staff")) {
        window.alert("Your account was changed. Please sign in again.")
        onSignedOut()
        return ""
      }
      await load()
      return message
    })

  const add = (event: React.FormEvent) => {
    event.preventDefault()
    void run(async () => {
      const added = await kitchenFetch<Account>("/api/auth/staff/accounts", { method: "POST", body: draft })
      setDraft(EMPTY)
      await load()
      return `${added.name} can now sign in as "${added.username}" with the password you chose.`
    })
  }

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <section className="rounded-[14px] border border-[#DDE4DE] bg-white p-4">
        <h2 className="text-lg font-extrabold">Staff accounts</h2>
        <p className="text-[#5B675F]">
          Staff can handle orders and messages. Only owners can change the menu, prices and shop settings, send
          notifications, and see reports.
        </p>
        <p aria-live="polite" className="mt-2 font-semibold text-green-800 empty:hidden">{done}</p>
        {error && <p role="alert" className="mt-2 font-semibold text-red-700">{error}</p>}
        {!accounts && !error && <p className="mt-2">Loading…</p>}
        <ul className="mt-2 divide-y">
          {accounts?.map((account) => (
            <li key={account.id} className="py-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className={`min-w-40 flex-1 ${account.active ? "" : "opacity-60"}`}>
                  <div className="font-bold">
                    {account.name}
                    {account.id === myId && " (you)"}
                  </div>
                  <div className="text-sm text-[#5B675F]">
                    {[
                      account.username,
                      account.role === "owner" ? "Owner" : "Staff",
                      !account.active ? "Switched off" : !account.ready ? "Has not chosen a password yet" : account.last_login_at
                        ? `Last sign-in ${new Date(account.last_login_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}`
                        : "Never signed in",
                    ].join(" · ")}
                  </div>
                </div>
                <Button
                  type="button" variant="outline" className="min-h-[44px]" disabled={busy}
                  onClick={() => setEditing(editing?.id === account.id ? null : { id: account.id, name: account.name, role: account.role, password: "" })}
                >
                  {editing?.id === account.id ? "Cancel" : "Change"}
                </Button>
                {account.id !== myId && (
                  <Button
                    type="button" variant="outline" disabled={busy}
                    className={`min-h-[44px] ${account.active ? "text-red-700" : ""}`}
                    onClick={() => {
                      if (account.active && !window.confirm(`Switch off ${account.name}'s account?\n\nThey are signed out right away. You can switch it on again later.`)) return
                      void change(account, { active: !account.active }, `${account.name}'s account is ${account.active ? "off" : "on"}.`)
                    }}
                  >
                    {account.active ? "Switch off" : "Switch on"}
                  </Button>
                )}
              </div>
              {editing?.id === account.id && (
                <form
                  className="mt-3 grid gap-3 rounded-xl bg-[#F2F6F1] p-3 font-semibold sm:grid-cols-3"
                  onSubmit={(event) => {
                    event.preventDefault()
                    const { name, role, password } = editing
                    void change(account, { name, role, ...(password ? { password } : {}) }, `${name}'s account was changed.`)
                  }}
                >
                  <label>
                    Name
                    <Input required maxLength={100} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className={field} />
                  </label>
                  <label>
                    May use
                    <RoleSelect value={editing.role} onChange={(role) => setEditing({ ...editing, role })} />
                  </label>
                  <label>
                    New password
                    <Input type="password" autoComplete="new-password" minLength={8} placeholder="Leave empty to keep it" value={editing.password} onChange={(e) => setEditing({ ...editing, password: e.target.value })} className={field} />
                  </label>
                  <Button type="submit" disabled={busy} className="h-11 bg-brand hover:bg-brand-dark sm:col-start-3">Save</Button>
                </form>
              )}
            </li>
          ))}
        </ul>
      </section>

      <form onSubmit={add} className="grid gap-3 rounded-[14px] border border-[#DDE4DE] bg-white p-4 font-semibold sm:grid-cols-2">
        <h2 className="text-lg font-extrabold sm:col-span-2">Add someone</h2>
        <label>
          Name
          <Input required maxLength={100} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={field} />
        </label>
        <label>
          Username
          <Input required autoCapitalize="none" autoComplete="off" spellCheck={false} maxLength={30} value={draft.username} onChange={(e) => setDraft({ ...draft, username: e.target.value })} className={field} />
        </label>
        <label>
          Password (at least 8 characters)
          <Input required type="password" autoComplete="new-password" minLength={8} value={draft.password} onChange={(e) => setDraft({ ...draft, password: e.target.value })} className={field} />
        </label>
        <label>
          May use
          <RoleSelect value={draft.role} onChange={(role) => setDraft({ ...draft, role })} />
        </label>
        <Button type="submit" disabled={busy} className="h-11 bg-brand hover:bg-brand-dark sm:col-start-2">Add account</Button>
      </form>
    </div>
  )
}
