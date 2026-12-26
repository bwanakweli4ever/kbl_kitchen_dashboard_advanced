import type { NextRequest } from "next/server"
import { forwardToBackend } from "@/lib/backend-proxy"

export const runtime = "nodejs"

/** Dashboard accounts: sign in, who am I, and (owners only) manage accounts. */
async function forward(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params
  return forwardToBackend(request, ["/auth/staff", ...path.map(encodeURIComponent)].join("/"))
}

export { forward as GET, forward as POST, forward as PATCH }
