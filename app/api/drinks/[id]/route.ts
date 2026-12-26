import { type NextRequest, NextResponse } from "next/server"
import { config } from "@/lib/config"

type Context = { params: Promise<{ id: string }> }

async function forward(request: NextRequest, { params }: Context, method: "PUT" | "DELETE") {
  const authorization = request.headers.get("authorization")
  if (!authorization) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: "Invalid drink id" }, { status: 400 })

  try {
    const response = await fetch(`${config.api.baseUrl}/api/drinks/${id}`, {
      method,
      headers: { Authorization: authorization, "Content-Type": "application/json" },
      ...(method === "PUT" ? { body: JSON.stringify(await request.json()) } : {}),
      signal: AbortSignal.timeout(30000),
    })
    const data = await response.json().catch(() => ({ error: `Backend responded with status ${response.status}` }))
    return NextResponse.json(data, { status: response.status })
  } catch (error) {
    console.error(`${method} drink error:`, error)
    return NextResponse.json({ error: "Could not reach the backend" }, { status: 502 })
  }
}

export const PUT = (request: NextRequest, context: Context) => forward(request, context, "PUT")
export const DELETE = (request: NextRequest, context: Context) => forward(request, context, "DELETE")
