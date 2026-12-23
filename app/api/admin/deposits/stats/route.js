import { NextResponse } from "next/server";
import { requireAdminSection } from "@/lib/apiAuth";
import { getDepositStats } from "@/lib/depositModel";

// Summary numbers for the admin deposits page:
//   GET -> { success, stats, paymentMethods }
// - `stats`: per-status { count, amountUSD, amountBDT } plus `total`
//   (drives the summary cards; read-only aggregation).
// - `paymentMethods`: distinct payment methods present in deposit data
//   (drives the filter dropdown).
// Additive endpoint — the existing /api/admin/deposits and
// /api/admin/deposits/count responses are untouched.
export async function GET(request) {
  try {
    const auth = await requireAdminSection(request, "deposits", "read", "view deposit stats");
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }
    const data = await getDepositStats();
    return NextResponse.json({ success: true, ...data });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error.message || "Failed to load deposit stats" },
      { status: 500 }
    );
  }
}
