import { requireCustomer, authFailure, handleError, okCached } from "@/lib/advertising/http";
import { getCustomerAccounts } from "@/lib/advertising/service";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireCustomer(request);
    if (!auth.ok) return authFailure(auth);
    const accounts = await getCustomerAccounts(auth.uid);
    return okCached({
      accounts: accounts.map((a) => ({
        id: a.id,
        metaAccountId: a.metaAccountId,
        name: a.name,
        status: a.statusLabel,
        accountStatus: a.accountStatus,
        health: a.health,
        currency: a.currency,
        balance: a.balance,
        spendCap: a.spendCap,
        amountSpent: a.amountSpent,
        credit: a.prepaidBalanceStatus === "available" ? a.prepaidBalance : null,
        creditStatus: a.prepaidBalanceStatus,
        assignmentSource: a.assignmentSource,
        syncStatus: a.syncStatus,
        disableReason: a.disableReason,
      })),
    }, request);
  } catch (error) {
    return handleError(error);
  }
}
