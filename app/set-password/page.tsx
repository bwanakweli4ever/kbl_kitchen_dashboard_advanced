"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { kitchenFetch, saveKitchenToken } from "@/lib/kitchen-session"

/** Opened with a one-time link: the owner chooses a password that nobody else has seen. */
export default function SetPassword() {
  const [code, setCode] = useState<string | null>(null)
  const [password, setPassword] = useState("")
  const [repeat, setRepeat] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [username, setUsername] = useState("")

  useEffect(() => {
    setCode(window.location.hash.slice(1))
    window.history.replaceState(null, "", window.location.pathname)
  }, [])

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (password !== repeat) return setError("The two passwords are not the same")
    setBusy(true)
    setError("")
    try {
      const session = await kitchenFetch<{ access_token: string; username: string }>("/api/auth/staff/password-link", {
        method: "POST",
        body: { code, password },
      })
      saveKitchenToken(session.access_token)
      setUsername(session.username)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F2F6F1] p-4">
      <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-xl">
        <img src="/logo.png" alt="KBL Bites" className="mx-auto mb-4 h-16 w-16 object-contain" />
        {username ? (
          <div className="text-center">
            <h1 className="text-2xl font-extrabold">Your password is set</h1>
            <p className="mt-2">
              From now on, sign in with the username <strong>{username}</strong>.
            </p>
            <Button asChild className="mt-6 h-12 w-full bg-brand text-base hover:bg-brand-dark">
              <a href="/">Open the kitchen dashboard</a>
            </Button>
          </div>
        ) : code === "" ? (
          <p className="text-center">This page only works with the link you were sent. Open that link again.</p>
        ) : (
          <form onSubmit={save} className="flex flex-col gap-4">
            <h1 className="text-center text-2xl font-extrabold">Choose your password</h1>
            <label className="font-semibold">
              New password
              <Input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 h-12 text-base" />
              <span className="text-sm font-normal text-[#5B675F]">At least 8 characters</span>
            </label>
            <label className="font-semibold">
              Repeat it
              <Input type="password" autoComplete="new-password" minLength={8} required value={repeat} onChange={(e) => setRepeat(e.target.value)} className="mt-1 h-12 text-base" />
            </label>
            {error && <p role="alert" className="font-semibold text-red-700">{error}</p>}
            <Button type="submit" disabled={busy || !code} className="h-12 bg-brand text-base hover:bg-brand-dark">
              {busy ? "Saving…" : "Save password"}
            </Button>
          </form>
        )}
      </div>
    </main>
  )
}
