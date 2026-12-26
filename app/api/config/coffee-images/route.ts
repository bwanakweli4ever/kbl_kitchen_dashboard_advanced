import { NextRequest, NextResponse } from "next/server";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || "https://backend.kblbites.com";

/** Passes a picture for the coffee menu on to the backend, which checks the sign-in and the file. */
export async function POST(request: NextRequest) {
  const authorization = request.headers.get("authorization");
  if (!authorization) {
    return NextResponse.json({ detail: "Authentication required" }, { status: 401 });
  }
  try {
    const response = await fetch(`${API_BASE_URL}/api/config/coffee-images`, {
      method: "POST",
      headers: { Authorization: authorization, "Content-Type": "application/octet-stream" },
      body: await request.arrayBuffer(),
    });
    return NextResponse.json(await response.json(), { status: response.status });
  } catch (error) {
    console.error("Error uploading coffee picture:", error);
    return NextResponse.json({ detail: "Could not reach the server" }, { status: 502 });
  }
}
