import { getWhatsAppSettings, logNotification } from "./whatsappSettingsModel";

const GRAPH_API_BASE = "https://graph.facebook.com/v22.0";

function formatPhone(phone) {
  let cleaned = phone.replace(/[^\d+]/g, "");
  if (!cleaned.startsWith("+")) {
    if (cleaned.startsWith("880")) cleaned = `+${cleaned}`;
    else if (cleaned.startsWith("0")) cleaned = `+88${cleaned}`;
    else cleaned = `+${cleaned}`;
  }
  return cleaned;
}

export async function sendWhatsAppMessage(phone, message) {
  const settings = await getWhatsAppSettings();
  if (!settings?.enabled) {
    await logNotification({
      type: "skipped",
      channel: "whatsapp",
      phone,
      message,
      reason: "WhatsApp notifications are disabled in settings",
    });
    return { success: false, skipped: true, reason: "Notifications disabled" };
  }

  if (!settings.phoneNumberId || !settings.accessToken) {
    await logNotification({
      type: "error",
      channel: "whatsapp",
      phone,
      message,
      reason: "WhatsApp API not configured (missing phoneNumberId or accessToken)",
    });
    return { success: false, error: "WhatsApp API not configured" };
  }

  const to = formatPhone(phone);
  const url = `${GRAPH_API_BASE}/${settings.phoneNumberId}/messages?access_token=${settings.accessToken}`;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "text",
        text: { preview_url: false, body: message },
      }),
    });

    const data = await res.json();

    if (data.error) {
      await logNotification({
        type: "error",
        channel: "whatsapp",
        phone: to,
        message,
        reason: data.error.message,
        meta: data.error,
      });
      return { success: false, error: data.error.message };
    }

    await logNotification({
      type: "sent",
      channel: "whatsapp",
      phone: to,
      message,
      meta: { msgId: data.messages?.[0]?.id },
    });

    return { success: true, msgId: data.messages?.[0]?.id };
  } catch (err) {
    await logNotification({
      type: "error",
      channel: "whatsapp",
      phone: to,
      message,
      reason: err.message,
    });
    return { success: false, error: err.message };
  }
}

export async function sendDepositApproved(phone, userName, amount, balance, options = {}) {
  const amountLabel = options?.amountLabel || `$${parseFloat(amount).toFixed(2)}`;
  const balanceLabel = options?.balanceLabel || `$${parseFloat(balance).toFixed(2)}`;
  const msg = `✅ *Deposit Approved*\n\nHi ${userName},\n\nYour deposit of *${amountLabel}* has been approved and credited to your wallet.\n\nCurrent Balance: *${balanceLabel}*\n\nThank you for choosing Adsbuzz!`;
  return sendWhatsAppMessage(phone, msg);
}

export async function sendDepositRejected(phone, userName, amount, reason, options = {}) {
  const amountLabel = options?.amountLabel || `$${parseFloat(amount).toFixed(2)}`;
  const msg = `❌ *Deposit Rejected*\n\nHi ${userName},\n\nYour deposit request of *${amountLabel}* has been rejected.\n\nReason: ${reason || "Not specified"}\n\nPlease contact support for more information.`;
  return sendWhatsAppMessage(phone, msg);
}
