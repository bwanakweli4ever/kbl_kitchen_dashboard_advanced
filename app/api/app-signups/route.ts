import type { NextRequest } from "next/server"
import { forwardToBackend } from "@/lib/backend-proxy"

export const runtime = "nodejs"

export const GET = (request: NextRequest) => forwardToBackend(request, "/api/app-signups")
