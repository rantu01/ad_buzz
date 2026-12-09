import { requireCustomer, authFailure, handleError, fail, okCached } from "@/lib/advertising/http";
import { getAdCreativeView } from "@/lib/advertising/service";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireCustomer(request);
    if (!auth.ok) return authFailure(auth);
    const { searchParams } = new URL(request.url);
    const data = await getAdCreativeView({
      uid: auth.uid,
      accountId: searchParams.get("accountId") || "",
      adId: searchParams.get("adId") || "",
    });
    if (data?.ok === false) return fail(data.message, data.status);
    return okCached(data, request);
  } catch (error) {
    return handleError(error);
  }
}
