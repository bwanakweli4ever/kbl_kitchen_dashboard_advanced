"use client"

import { useEffect, useState } from "react"

/** "Live · updated 5s ago" chip in the top bar. */
export function LiveStatus({ isLive, lastUpdate }: { isLive: boolean; lastUpdate: Date | null }) {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    setNow(Date.now())
    const interval = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(interval)
  }, [])

  let ago = "…"
  if (now && lastUpdate) {
    const seconds = Math.max(0, Math.floor((now - lastUpdate.getTime()) / 1000))
    ago = seconds < 60 ? `${seconds}s ago` : `${Math.floor(seconds / 60)} min ago`
  }
  return (
    <span
      title={isLive ? "New orders arrive straight away" : "Live connection is down; orders are checked every 30 seconds"}
      className={`inline-flex min-h-[32px] items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[13px] font-semibold ${
        isLive ? "bg-green-100 text-green-900" : "bg-amber-100 text-amber-900"
      }`}
    >
      <span className={`h-2 w-2 rounded-full ${isLive ? "bg-green-700" : "bg-amber-600"}`} aria-hidden="true" />
      {isLive ? "Live" : "Reconnecting"} · updated {ago}
    </span>
  )
}
