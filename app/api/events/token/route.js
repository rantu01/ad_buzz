import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/apiAuth";
import { createSseTicket } from "@/lib/sseManager";

export async function POST(request) {
  const auth = await getAuthenticatedUser(request);
  if (!auth.ok) {
    return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
  }
  const ticket = createSseTicket(auth.uid);
  return NextResponse.json({ success: true, ticket });
}
