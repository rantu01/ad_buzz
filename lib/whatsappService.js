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

/**
 * Test WhatsApp API connection by fetching the phone number info.
 * Returns { success: boolean, message: string, data?: object }
 */
export async function testWhatsAppConnection() {
  const settings = await getWhatsAppSettings();
  if (!settings?.phoneNumberId || !settings?.accessToken) {
    return { success: false, message: "Phone Number ID and Access Token are required" };
  }

  const url = `${GRAPH_API_BASE}/${settings.phoneNumberId}?fields=id,verified_name,display_phone_number,quality_rating,code_verification_status`;
  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${settings.accessToken}` },
    });
    const data = await res.json();

    if (data.error) {
      await logNotification({
        type: "error",
        channel: "whatsapp",
        reason: `Connection test failed: ${data.error.message}`,
        meta: data.error,
      });
      return { success: false, message: data.error.message };
    }

    await logNotification({
      type: "sent",
      channel: "whatsapp",
      reason: "Connection test successful",
      meta: { phoneNumberId: data.id, verifiedName: data.verified_name, displayPhone: data.display_phone_number },
    });

    return {
      success: true,
      message: `Connected to WhatsApp Business Account: ${data.verified_name || data.display_phone_number || data.id}`,
      data: {
        phoneNumberId: data.id,
        verifiedName: data.verified_name,
        displayPhoneNumber: data.display_phone_number,
        qualityRating: data.quality_rating,
        codeVerificationStatus: data.code_verification_status,
      },
    };
  } catch (err) {
    await logNotification({
      type: "error",
      channel: "whatsapp",
      reason: `Connection test error: ${err.message}`,
    });
    return { success: false, message: err.message };
  }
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

/**
 * Send wallet freeze notification
 */
export async function sendWalletFrozen(phone, userName, reason, balance, options = {}) {
  const balanceLabel = options?.balanceLabel || `$${parseFloat(balance).toFixed(2)}`;
  const msg = `🔒 *Account Frozen*\n\nHi ${userName},\n\nYour Adsbuzz account has been temporarily frozen.\n\nReason: ${reason || "Not specified"}\n\nCurrent Balance: *${balanceLabel}*\n\nPlease contact support for assistance.`;
  return sendWhatsAppMessage(phone, msg);
}

/**
 * Send wallet unfreeze notification
 */
export async function sendWalletUnfrozen(phone, userName, balance, options = {}) {
  const balanceLabel = options?.balanceLabel || `$${parseFloat(balance).toFixed(2)}`;
  const msg = `✅ *Account Restored*\n\nHi ${userName},\n\nYour Adsbuzz account has been restored and is now active.\n\nCurrent Balance: *${balanceLabel}*\n\nYou can resume using all services normally.\n\nThank you for choosing Adsbuzz!`;
  return sendWhatsAppMessage(phone, msg);
}
