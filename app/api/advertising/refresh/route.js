import { requireCustomer, authFailure, handleError, ok } from "@/lib/advertising/http";
import { getCustomerAccounts, invalidateAdvertisingCaches } from "@/lib/advertising/service";
import { deleteCachedEntries } from "@/lib/advertising/models";
import { normalizeAccountId } from "@/lib/advertising/constants";

export const dynamic = "force-dynamic";

// Explicit cache invalidation for the accounts this customer can access.
export async function POST(request) {
  try {
    const auth = await requireCustomer(request);
    if (!auth.ok) return authFailure(auth);
    const body = await request.json().catch(() => ({}));
    const accounts = await getCustomerAccounts(auth.uid);
    const requested = normalizeAccountId(body.accountId);
    let cleared = 0;
    for (const account of accounts) {
      const id = normalizeAccountId(account.metaAccountId);
      const prefix = requested && requested !== id ? null : id;
      if (prefix) cleared += await deleteCachedEntries(prefix);
    }
    await invalidateAdvertisingCaches({ uid: auth.uid }).catch(() => null);
    return ok({ cleared, message: "Cached advertising data cleared. The next request will read live Meta data." });
  } catch (error) {
    return handleError(error);
  }
}
