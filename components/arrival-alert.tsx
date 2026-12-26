"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { BellRing } from "lucide-react"
import type { Order } from "@/hooks/use-real-time-orders"
import { carOf } from "./order-card"

const STORAGE_KEY = "kbl_answered_arrivals"
const RING_EVERY_MS = 6000 // the sound lasts 4 seconds
const RING_FOR_MS = 3 * 60 * 1000 // after this the bar stays, silently

/** A second ring gets a new time, so it counts as a new arrival. */
const keyOf = (order: Order) => `${order.id}@${order.customer_here_at}`

function readAnswered(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]")
    return Array.isArray(saved) ? saved : []
  } catch {
    return []
  }
}

/** A customer is outside and rang the bell: keep ringing on every tab until someone answers. */
export function ArrivalAlert({
  orders,
  soundEnabled,
  volume,
  notify,
}: {
  orders: Order[]
  soundEnabled: boolean
  volume: number
  notify: (title: string, body: string, tag: string) => void
}) {
  const [answered, setAnswered] = useState<string[] | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const notifiedRef = useRef<Set<string>>(new Set())

  useEffect(() => setAnswered(readAnswered()), [])

  const waiting = useMemo(
    () => (answered ? orders.filter((order) => order.customer_here_at && !answered.includes(keyOf(order))) : []),
    [orders, answered],
  )
  const waitingKeys = waiting.map(keyOf).join("|")

  useEffect(() => {
    waiting.forEach((order) => {
      if (notifiedRef.current.has(keyOf(order))) return
      notifiedRef.current.add(keyOf(order))
      const car = carOf(order)
      notify("A customer is outside!", `Order #${order.id}${car ? `, ${car}` : ""}`, `here-${order.id}`)
    })
  }, [waiting, notify])

  useEffect(() => {
    if (!waitingKeys || !soundEnabled) return
    const audio = (audioRef.current ??= new Audio("/sounds/here.wav"))
    audio.volume = volume / 100
    const ring = () => {
      audio.currentTime = 0
      audio.play().catch((error) => console.warn("Arrival bell was not played:", error))
    }
    ring()
    const repeat = setInterval(ring, RING_EVERY_MS)
    const stop = setTimeout(() => clearInterval(repeat), RING_FOR_MS)
    return () => {
      clearInterval(repeat)
      clearTimeout(stop)
      audio.pause()
    }
  }, [waitingKeys, soundEnabled, volume])

  const answer = useCallback((order: Order) => {
    setAnswered((previous) => {
      const next = [...(previous || []), keyOf(order)].slice(-100)
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      return next
    })
  }, [])

  if (waiting.length === 0) return null
  return (
    <div role="alert" className="fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-2xl flex-col gap-2">
      {waiting.map((order) => {
        const car = carOf(order)
        return (
          <div key={keyOf(order)} className="flex flex-wrap items-center gap-3 rounded-2xl bg-orange-700 p-4 text-white shadow-2xl">
            <BellRing className="h-9 w-9 shrink-0 motion-safe:animate-bounce" aria-hidden />
            <div className="min-w-40 flex-1">
              <div className="text-xl font-extrabold leading-tight">{car || order.profile_name || "A customer"} is outside</div>
              <div className="text-base">
                Order #{order.id}
                {car && order.profile_name ? ` for ${order.profile_name}` : ""}
              </div>
            </div>
            <button
              type="button"
              onClick={() => answer(order)}
              className="min-h-[52px] rounded-xl bg-white px-5 text-lg font-extrabold text-orange-800 hover:bg-orange-50"
            >
              Going out now
            </button>
          </div>
        )
      })}
    </div>
  )
}
