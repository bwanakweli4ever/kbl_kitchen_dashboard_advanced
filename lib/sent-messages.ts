// Remembers replies this dashboard sent in the last few minutes.
// The conversation summary from the backend lists each customer's latest message without saying
// who wrote it, so a kitchen reply could look like a new customer message and ring the alarm.
const REMEMBER_MS = 10 * 60 * 1000

const normalizeWaId = (value?: string | null) => (value || "").replace(/[^\d]/g, "")
const normalizeBody = (value?: string | null) => (value || "").trim()

const recent: { waId: string; body: string; at: number }[] = []

export function recordKitchenSent(waId?: string | null, body?: string | null) {
  const now = Date.now()
  recent.push({ waId: normalizeWaId(waId), body: normalizeBody(body), at: now })
  while (recent.length > 0 && now - recent[0].at > REMEMBER_MS) recent.shift()
}

export function wasSentByKitchenRecently(waId?: string | null, body?: string | null) {
  const now = Date.now()
  const id = normalizeWaId(waId)
  const text = normalizeBody(body)
  return recent.some((m) => now - m.at <= REMEMBER_MS && m.waId === id && m.body === text)
}
