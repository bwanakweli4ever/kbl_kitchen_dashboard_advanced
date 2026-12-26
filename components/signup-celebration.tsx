"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { X } from "lucide-react"
import { kitchenFetch } from "@/lib/kitchen-session"
import { signupDetail, type Signup, type SignupPage } from "@/lib/app-signups"
import { SIGNUP_EVENT } from "@/hooks/use-live-events"

const LAST_SEEN_KEY = "kbl_last_signup_seen"
const SHOW_MS = 9000
const CHECK_EVERY_MS = 5 * 60 * 1000 // in case the live connection is down
const MOST_AT_ONCE = 3 // after a night, one card says how many joined
const COLOURS = ["#FDBA38", "#1B6545", "#E4572E", "#7FC8A9", "#F6E7C1"]

type Card = { key: string; title: string; detail: string }

const cardOf = (signup: Signup): Card => ({
  key: String(signup.id),
  title: `${signup.name?.trim().split(/\s+/)[0] || "Someone"} just joined the app!`,
  detail: signupDetail(signup),
})

/** A new app user: confetti and a small card that never covers the page or takes the focus. */
export function SignupCelebration() {
  const [cards, setCards] = useState<Card[]>([])
  const checkingRef = useRef(false)
  const againRef = useRef(false)

  const check = useCallback(async () => {
    if (checkingRef.current) {
      againRef.current = true
      return
    }
    checkingRef.current = true
    try {
      do {
        againRef.current = false
        const seen = localStorage.getItem(LAST_SEEN_KEY)
        // The first time on this device there is nothing to catch up on
        const query = seen ? `after=${encodeURIComponent(seen)}&limit=200` : "limit=1"
        const { signups } = await kitchenFetch<SignupPage>(`/api/app-signups?${query}`)
        if (!seen) localStorage.setItem(LAST_SEEN_KEY, signups[0]?.completed_at ?? "2000-01-01T00:00:00+00:00")
        else if (signups.length > 0) {
          localStorage.setItem(LAST_SEEN_KEY, signups[0].completed_at)
          const fresh =
            signups.length > MOST_AT_ONCE
              ? [{ key: signups[0].completed_at, title: `${signups.length} new people joined the app!`, detail: "" }]
              : [...signups].reverse().map(cardOf)
          setCards((current) => [...current, ...fresh])
        }
      } while (againRef.current)
    } catch (error) {
      console.warn("New signups could not be checked:", error)
    } finally {
      checkingRef.current = false
    }
  }, [])

  useEffect(() => {
    void check()
    const timer = setInterval(check, CHECK_EVERY_MS)
    window.addEventListener(SIGNUP_EVENT, check)
    return () => {
      clearInterval(timer)
      window.removeEventListener(SIGNUP_EVENT, check)
    }
  }, [check])

  const card = cards[0]
  const next = useCallback(() => setCards((current) => current.slice(1)), [])
  useEffect(() => {
    if (!card) return
    const timer = setTimeout(next, SHOW_MS)
    return () => clearTimeout(timer)
  }, [card, next])

  return (
    <div role="status" className="pointer-events-none fixed inset-x-3 top-20 z-[60] flex justify-center">
      {card && (
        <div key={card.key} className="signup-card pointer-events-auto relative flex max-w-md items-center gap-3 rounded-2xl border-2 border-[#FDBA38] bg-white py-3 pl-4 pr-2 shadow-2xl">
          <div aria-hidden className="pointer-events-none absolute inset-0">
            {Array.from({ length: 36 }, (_, i) => (
              <span
                key={i}
                className="signup-confetti"
                style={{
                  background: COLOURS[i % COLOURS.length],
                  ["--x" as string]: `${Math.cos((i / 36) * Math.PI * 2) * (90 + (i % 4) * 45)}px`,
                  ["--y" as string]: `${Math.sin((i / 36) * Math.PI * 2) * (50 + (i % 3) * 25)}px`,
                  ["--turn" as string]: `${(i % 2 ? 1 : -1) * (240 + i * 20)}deg`,
                  animationDelay: `${(i % 6) * 60}ms`,
                }}
              />
            ))}
          </div>
          <span aria-hidden className="signup-emoji text-4xl">🎉</span>
          <div>
            <div className="text-lg font-extrabold leading-tight">{card.title}</div>
            {card.detail && <div className="text-[#5B675F]">Signed up {card.detail}</div>}
          </div>
          <button type="button" onClick={next} aria-label="Close" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-gray-100">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
      )}
    </div>
  )
}
