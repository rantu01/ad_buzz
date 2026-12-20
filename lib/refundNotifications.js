import { createNotification, createNotificationsForUids } from "./notificationModel";
import { getStaffUidsForPermissions } from "./userModel";
import { emitToUser } from "./sseManager";
import { PERMISSIONS } from "./permissions";

// Best-effort persistent + live notification for a newly submitted claim.
// The recipient list is permission-filtered; customers never receive this event.
export async function notifyRefundClaim({ refund } = {}) {
  try {
    if (!refund?._id || !refund?.uid) return;
    const staffUids = await getStaffUidsForPermissions([
      PERMISSIONS.VIEW_DEPOSITS,
      PERMISSIONS.APPROVE_DEPOSITS,
      PERMISSIONS.REJECT_DEPOSITS,
    ]);
    if (staffUids.length === 0) return;

    const clientLabel = refund.clientName || refund.clientEmail || refund.email || "Client";
    const amountLabel = `$${Number(refund.amount || 0).toFixed(2)}`;
    const refLabel = refund.requestId || String(refund._id);
    const notifications = await createNotificationsForUids(staffUids, {
      role: "staff",
      type: "deposit_refund_requested",
      title: `New refund claim from ${clientLabel}`,
      body: `${amountLabel} refund request ${refLabel} is waiting for review.`,
      link: "/admin/refund-verifications",
      refType: "deposit",
      refId: String(refund._id),
      dedupeKey: `refund_claim:${refund._id}`,
    });

    for (const notification of notifications) {
      if (notification?.uid) emitToUser(notification.uid, "notify", { notification });
    }
  } catch (error) {
    console.error("[refunds] claim notification failed:", error?.message || error);
  }
}

// Best-effort persistent + live notifications for a refund decision.
// Never throws: notification delivery must not break the money mutation.
export async function notifyRefundDecision({ refund, status, note = "", reason = "", actor } = {}) {
  try {
    if (!refund?._id || !refund?.uid) return;
    const approved = status === "approved";
    const amountLabel = `$${Number(refund.amount || 0).toFixed(2)}`;
    const refLabel = refund.requestId || String(refund._id);
    const type = approved ? "deposit_refund_approved" : "deposit_refund_rejected";
    const title = approved ? `Refund ${refLabel} approved` : `Refund ${refLabel} rejected`;

    let customerBody = approved
      ? `Your refund request of ${amountLabel} was approved and deducted from your wallet balance.`
      : `Your refund request of ${amountLabel} was rejected.${reason ? ` Reason: ${reason}` : ""}`;
    if (approved && note) customerBody += ` Admin note: ${note}`;

    const customerNotif = await createNotification({
      uid: refund.uid,
      role: "customer",
      type,
      title,
      body: customerBody,
      link: "/user-dashboard/refunds",
      // Kept under the existing "deposit" notification category so it is
      // visible in the customer's notification bell/history.
      refType: "deposit",
      refId: String(refund._id),
      dedupeKey: `refund_${status}:${refund._id}`,
    });
    if (customerNotif) {
      emitToUser(refund.uid, "notify", { notification: customerNotif });
    }

    const staffUids = await getStaffUidsForPermissions(
      [PERMISSIONS.VIEW_DEPOSITS, PERMISSIONS.APPROVE_DEPOSITS, PERMISSIONS.REJECT_DEPOSITS],
      actor?.uid ? [actor.uid] : []
    );
    if (staffUids.length > 0) {
      const clientLabel = refund.clientName || refund.email || "Client";
      const created = await createNotificationsForUids(staffUids, {
        role: "staff",
        type,
        title: `${clientLabel}: ${title}`,
        body: approved
          ? `${amountLabel} refund approved for ${clientLabel}.`
          : `${amountLabel} refund rejected for ${clientLabel}.`,
        link: "/admin/refund-verifications",
        refType: "deposit",
        refId: String(refund._id),
        dedupeKey: `refund_${status}:${refund._id}`,
      });
      for (const notification of created) {
        if (notification?.uid) {
          emitToUser(notification.uid, "notify", { notification });
        }
      }
    }

  } catch (error) {
    console.error("[refunds] notification failed:", error?.message || error);
  }
}
