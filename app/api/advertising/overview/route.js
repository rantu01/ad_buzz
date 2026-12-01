import { requireCustomer, authFailure, handleError, readParams, dateInput, ok } from "@/lib/advertising/http";
import { getCustomerOverview } from "@/lib/advertising/service";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireCustomer(request);
    if (!auth.ok) return authFailure(auth);
    const params = readParams(request);
    const data = await getCustomerOverview(auth.uid, dateInput(params));
    return ok(data);
  } catch (error) {
    return handleError(error);
  }
}
