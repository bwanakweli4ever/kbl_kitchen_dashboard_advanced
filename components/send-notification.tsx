"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Loader2, Send, Trash2, X } from "lucide-react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"

type Kind = "open" | "holiday" | "emergency" | "news"
type Customer = { id: number; profile_name: string | null; phone: string | null; email: string | null }
type Announcement = {
  id: number
  kind: Kind | "promo"
  title: string
  message: string
  audience: "all" | "selected"
  created_at: string
  status: "sending" | "sent" | "interrupted"
  sent_count: number
  failed_count: number
  recipients: number
  problem: string | null
  removed: boolean
}

const TEMPLATES: { kind: Kind; label: string; title: string; message: string }[] = [
  { kind: "open", label: "Open today", title: "We are open today!", message: "Come by or order in the app. See you soon!" },
  { kind: "holiday", label: "Holiday", title: "Holiday hours", message: "We are closed on [day] and open again on [day]. Happy holidays!" },
  { kind: "emergency", label: "Emergency closure", title: "We are closed right now", message: "We had to close unexpectedly and will tell you as soon as we are open again. Sorry!" },
  { kind: "news", label: "News", title: "", message: "" },
]

async function call(path: string, options: RequestInit = {}) {
  const response = await fetch(`/api/announcements${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("kitchen_token") ?? ""}` },
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(typeof result.detail === "string" ? result.detail : "Something is missing or too long. Check the text.")
  }
  return result
}

const nameOf = (customer: Customer) => customer.profile_name || customer.phone || customer.email || `Customer ${customer.id}`
const people = (count: number) => `${count} customer${count === 1 ? "" : "s"}`
const phonesText = (count: number) => `${count} phone${count === 1 ? "" : "s"}`

function resultOf(item: Announcement) {
  if (item.kind === "promo") return "Sent by Fidloy"
  if (item.status === "sending") return "Sending…"
  if (item.status === "interrupted") return "Sending was interrupted. Some phones may not have it."
  if (item.problem) return `In the app only. ${item.problem}`
  return `Arrived at ${phonesText(item.sent_count)}${item.failed_count ? `, ${item.failed_count} could not be reached` : ""}`
}

export function SendNotification() {
  const [kind, setKind] = useState<Kind>("news")
  const [title, setTitle] = useState("")
  const [message, setMessage] = useState("")
  const [audience, setAudience] = useState<"all" | "selected">("all")
  const [chosen, setChosen] = useState<Customer[]>([])
  const [search, setSearch] = useState("")
  const [found, setFound] = useState<Customer[]>([])
  const [history, setHistory] = useState<Announcement[]>([])
  const [phones, setPhones] = useState<number | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [sending, setSending] = useState(false)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)
  // One id per notification: pressing Send again after a lost answer cannot send it twice.
  const requestId = useRef("")

  const load = useCallback(async () => {
    try {
      const result = await call("")
      setHistory(result.announcements)
      setPhones(result.phones)
    } catch (e) {
      setNotice({ ok: false, text: (e as Error).message })
    }
  }, [])

  useEffect(() => void load(), [load])

  const isSending = history.some((item) => item.status === "sending")
  useEffect(() => {
    if (!isSending) return
    const timer = setInterval(load, 3000)
    return () => clearInterval(timer)
  }, [isSending, load])

  useEffect(() => {
    if (audience !== "selected") return
    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        const result = await call(`/customers?q=${encodeURIComponent(search)}`)
        if (!cancelled) setFound(result.customers)
      } catch (e) {
        if (!cancelled) setNotice({ ok: false, text: (e as Error).message })
      }
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [audience, search])

  const unfinished = /\[[^\]]*\]/.test(`${title} ${message}`)
  const missing = !title.trim()
    ? "Write a title."
    : !message.trim()
      ? "Write a message."
      : unfinished
        ? "Replace the text in [brackets] first."
        : audience === "selected" && chosen.length === 0
          ? "Choose at least one customer."
          : ""
  const receivers = audience === "all" ? "everyone who uses the app" : people(chosen.length)

  const send = async () => {
    setSending(true)
    setNotice(null)
    try {
      await call("", {
        method: "POST",
        body: JSON.stringify({
          request_id: requestId.current,
          kind,
          title,
          message,
          audience,
          customer_ids: audience === "selected" ? chosen.map((customer) => customer.id) : [],
        }),
      })
      setNotice({ ok: true, text: `Sent to ${receivers}.` })
      setTitle("")
      setMessage("")
      setChosen([])
      setAudience("all")
      requestId.current = ""
    } catch (e) {
      setNotice({ ok: false, text: (e as Error).message })
    } finally {
      setSending(false)
      setConfirming(false)
      void load()
    }
  }

  const remove = async (id: number) => {
    try {
      await call(`/${id}`, { method: "DELETE" })
      await load()
    } catch (e) {
      setNotice({ ok: false, text: (e as Error).message })
    }
  }

  return (
    <div className="flex max-w-5xl flex-col gap-5">
      <div>
        <h1 className="text-[26px] font-extrabold leading-tight">Send notification</h1>
        <p className="text-[15px] text-[#5B675F]">
          Customers get it on their phone and find it later in the app under Notifications.
        </p>
      </div>

      {notice && (
        <p role="status" className={`rounded-[10px] border p-3 font-semibold ${notice.ok ? "border-green-300 bg-green-50 text-green-900" : "border-red-300 bg-red-50 text-red-800"}`}>
          {notice.text}
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
        <section className="flex flex-col gap-4 rounded-[14px] border border-[#DDE4DE] bg-white p-4">
          <div role="group" aria-label="Start from" className="flex flex-wrap gap-2">
            {TEMPLATES.map((template) => (
              <Button
                key={template.kind}
                type="button"
                variant={kind === template.kind ? "default" : "outline"}
                aria-pressed={kind === template.kind}
                onClick={() => {
                  setKind(template.kind)
                  setTitle(template.title)
                  setMessage(template.message)
                }}
              >
                {template.label}
              </Button>
            ))}
          </div>
          <div className="space-y-1">
            <Label htmlFor="notification-title">Title</Label>
            <Input id="notification-title" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="notification-message">Message</Label>
            <Textarea id="notification-message" rows={4} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} />
          </div>

          <div role="group" aria-label="Who gets it" className="flex flex-wrap gap-2">
            <Button type="button" variant={audience === "all" ? "default" : "outline"} aria-pressed={audience === "all"} onClick={() => setAudience("all")}>
              Everyone
            </Button>
            <Button type="button" variant={audience === "selected" ? "default" : "outline"} aria-pressed={audience === "selected"} onClick={() => setAudience("selected")}>
              Only some customers
            </Button>
          </div>

          {audience === "selected" && (
            <div className="space-y-2">
              {chosen.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {chosen.map((customer) => (
                    <button
                      key={customer.id}
                      type="button"
                      aria-label={`Remove ${nameOf(customer)}`}
                      onClick={() => setChosen(chosen.filter((other) => other.id !== customer.id))}
                      className="inline-flex min-h-9 items-center gap-1 rounded-full bg-green-100 px-3 text-sm font-semibold text-green-900"
                    >
                      {nameOf(customer)} <X className="h-4 w-4" aria-hidden />
                    </button>
                  ))}
                </div>
              )}
              <Label htmlFor="notification-search">Find a customer</Label>
              <Input id="notification-search" placeholder="Name, phone or email" value={search} onChange={(e) => setSearch(e.target.value)} />
              <ul className="max-h-60 divide-y overflow-y-auto rounded-[10px] border">
                {found
                  .filter((customer) => !chosen.some((other) => other.id === customer.id))
                  .map((customer) => (
                    <li key={customer.id}>
                      <button type="button" onClick={() => setChosen([...chosen, customer])} className="flex min-h-11 w-full flex-wrap items-center gap-x-3 px-3 py-2 text-left hover:bg-[#F0F5F0]">
                        <span className="font-semibold">{nameOf(customer)}</span>
                        <span className="text-sm text-[#5B675F]">{[customer.phone, customer.email].filter(Boolean).join(" · ")}</span>
                      </button>
                    </li>
                  ))}
                {found.length === 0 && <li className="p-3 text-sm text-[#5B675F]">No customer found</li>}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              size="lg"
              disabled={!!missing || sending}
              onClick={() => {
                requestId.current ||= crypto.randomUUID()
                setConfirming(true)
              }}
            >
              <Send className="mr-2 h-4 w-4" aria-hidden /> Send
            </Button>
            <span className="text-sm text-[#5B675F]">
              {missing || (audience === "all" && phones !== null ? `The app is on ${phonesText(phones)} with notifications.` : "")}
            </span>
          </div>
        </section>

        <aside aria-label="Preview" className="self-start rounded-[28px] bg-[#1F2D26] p-4 pb-10">
          <p className="mb-3 text-center text-sm text-white/80">On the phone</p>
          <div className="flex gap-3 rounded-2xl bg-white/95 p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/apple-touch-icon.png" alt="" className="h-9 w-9 rounded-lg" />
            <div className="min-w-0">
              <div className="break-words text-[15px] font-bold leading-tight">{title || "Title"}</div>
              <div className="line-clamp-4 whitespace-pre-line break-words text-sm">{message || "Message"}</div>
            </div>
          </div>
        </aside>
      </div>

      <section className="rounded-[14px] border border-[#DDE4DE] bg-white p-4">
        <h2 className="mb-2 text-lg font-extrabold">Sent before</h2>
        {history.length === 0 && <p className="text-[#5B675F]">Nothing sent yet</p>}
        <ul className="divide-y">
          {history.map((item) => (
            <li key={item.id} className="flex flex-wrap items-start gap-3 py-3">
              <div className="min-w-60 flex-1">
                <div className="font-bold">{item.title}</div>
                <div className="whitespace-pre-line break-words text-[15px]">{item.message}</div>
                <div className="mt-1 text-sm text-[#5B675F]">
                  {new Date(item.created_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })} ·{" "}
                  {item.audience === "all" ? "Everyone" : people(item.recipients)} · {resultOf(item)}
                </div>
              </div>
              {item.removed ? (
                <span className="text-sm text-[#5B675F]">Removed from the app</span>
              ) : (
                <Button type="button" variant="outline" onClick={() => remove(item.id)}>
                  <Trash2 className="mr-2 h-4 w-4" aria-hidden /> Remove from app
                </Button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <AlertDialog open={confirming} onOpenChange={(open) => !sending && setConfirming(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send to {receivers}?</AlertDialogTitle>
            <AlertDialogDescription className="whitespace-pre-line">
              {`"${title}"\n${message}\n\nOnce it is on a phone it cannot be taken back.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={sending}>Go back</AlertDialogCancel>
            <AlertDialogAction
              disabled={sending}
              onClick={(event) => {
                event.preventDefault()
                void send()
              }}
            >
              {sending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />} Send now
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
