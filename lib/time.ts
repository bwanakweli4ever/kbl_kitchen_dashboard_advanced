// The backend stores times in UTC and sends them without saying so ("2026-12-26T12:07:02").
// A browser in Kigali reads that as local time, 2 hours early, which also puts orders made just
// after midnight on the wrong day. The API routes mark them as UTC before any page sees them.

const TIME_WITHOUT_ZONE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/

/** Returns the same data with every "..._at" time marked as UTC. Times that already have a zone are kept. */
export function withUtcTimes<T>(data: T): T {
  if (Array.isArray(data)) return data.map((entry) => withUtcTimes(entry)) as T
  if (!data || typeof data !== "object") return data
  return Object.fromEntries(
    Object.entries(data).map(([key, value]) => [
      key,
      key.endsWith("_at") && typeof value === "string" && TIME_WITHOUT_ZONE.test(value)
        ? `${value.replace(" ", "T")}Z`
        : withUtcTimes(value),
    ]),
  ) as T
}

/** The calendar day on this device, as "2026-12-26". toISOString() would give the UTC day instead. */
export function dayKey(date: Date) {
  const two = (value: number) => String(value).padStart(2, "0")
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
}
