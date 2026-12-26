export type Role = "owner" | "staff"
export type KitchenUser = { id: number | null; name: string | null; username: string | null; role: Role }

export function saveKitchenToken(token: string) {
  localStorage.setItem("kitchen_token", token)
  localStorage.setItem("kitchen_token_timestamp", Date.now().toString())
}

/** Calls the dashboard's own API as the signed-in person. Throws the backend's explanation. */
export async function kitchenFetch<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const response = await fetch(path, {
    method: options.method ?? "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${localStorage.getItem("kitchen_token") ?? ""}`,
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw Object.assign(new Error(typeof result.detail === "string" ? result.detail : "Something went wrong. Please try again."), {
      status: response.status,
    })
  }
  return result
}
