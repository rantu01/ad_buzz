import { NextResponse } from "next/server";
import { getStaffUsers } from "@/lib/chatModel";
import { requireChatStaff } from "@/lib/chatAuth";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const uid = searchParams.get("uid");
    if (!uid) return NextResponse.json({ success: false, message: "uid required" }, { status: 400 });
    const auth = await requireChatStaff(request, "read", uid);
    if (!auth.ok) return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    const staff = await getStaffUsers();
    return NextResponse.json({ success: true, staff });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
