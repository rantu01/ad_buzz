import { NextResponse } from "next/server";
import { getWhatsAppSettings, logNotification } from "@/lib/whatsappSettingsModel";

const VERIFY_TOKEN = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || "adbuzz_whatsapp_verify";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    console.log("[whatsapp-webhook] Verification challenge accepted.");
    return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
  }

  console.warn("[whatsapp-webhook] Verification failed: bad verify token.");
  return NextResponse.json({ success: false, message: "Invalid verify token" }, { status: 403 });
}

export async function POST(request) {
  try {
    const body = await request.json();
    console.log("[whatsapp-webhook] Received:", JSON.stringify(body, null, 2));

    // Log incoming webhook
    await logNotification({
      type: "webhook",
      channel: "whatsapp",
      message: "Incoming WhatsApp webhook",
      meta: body,
    });

    // Process the webhook payload
    await processWebhookPayload(body);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[whatsapp-webhook] Error:", error);
    await logNotification({
      type: "error",
      channel: "whatsapp",
      reason: `Webhook processing error: ${error.message}`,
      meta: { error: error.message },
    });
    return NextResponse.json({ success: false, message: "Webhook processing failed" }, { status: 500 });
  }
}

async function processWebhookPayload(payload) {
  // WhatsApp Business API webhook structure:
  // {
  //   "object": "whatsapp_business_account",
  //   "entry": [{
  //     "id": "WABA_ID",
  //     "changes": [{
  //       "field": "messages",
  //       "value": {
  //         "messaging_product": "whatsapp",
  //         "metadata": { "display_phone_number": "...", "phone_number_id": "..." },
  //         "contacts": [{ "profile": { "name": "..." }, "wa_id": "..." }],
  //         "messages": [{ ...message object... }]
  //       }
  //     }]
  //   }]
  // }

  const entries = Array.isArray(payload?.entry) ? payload.entry : [];

  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];

    for (const change of changes) {
      if (change?.field === "messages" && change?.value) {
        const value = change.value;
        const messages = Array.isArray(value?.messages) ? value.messages : [];
        const contacts = Array.isArray(value?.contacts) ? value.contacts : [];

        // Build a contact lookup by wa_id
        const contactByWaId = new Map();
        for (const contact of contacts) {
          if (contact?.wa_id) {
            contactByWaId.set(contact.wa_id, contact);
          }
        }

        for (const message of messages) {
          await processIncomingMessage(message, contactByWaId.get(message.from), value);
        }
      }
    }
  }
}

async function processIncomingMessage(message, contact, metadata) {
  const from = message?.from; // WhatsApp ID (phone number without +)
  const messageType = message?.type; // text, image, document, audio, video, location, contacts, button, interactive, etc.
  const timestamp = message?.timestamp ? new Date(parseInt(message.timestamp) * 1000) : new Date();
  const msgId = message?.id;

  const contactName = contact?.profile?.name || "Unknown";
  const phoneNumber = from ? `+${from}` : "Unknown";

  console.log(`[whatsapp-webhook] Message from ${phoneNumber} (${contactName}): type=${messageType}, id=${msgId}`);

  // Log the incoming message
  await logNotification({
    type: "received",
    channel: "whatsapp",
    phone: phoneNumber,
    message: `[${messageType}] ${getMessageText(message)}`,
    meta: { msgId, contactName, messageType, timestamp: timestamp.toISOString() },
  });

  // Handle different message types
  switch (messageType) {
    case "text":
      await handleTextMessage(message, phoneNumber, contactName);
      break;
    case "interactive":
      await handleInteractiveMessage(message, phoneNumber, contactName);
      break;
    case "button":
      await handleButtonMessage(message, phoneNumber, contactName);
      break;
    default:
      console.log(`[whatsapp-webhook] Unhandled message type: ${messageType}`);
  }
}

function getMessageText(message) {
  if (!message) return "";
  switch (message.type) {
    case "text":
      return message.text?.body || "";
    case "interactive":
      if (message.interactive?.type === "button_reply") {
        return `Button: ${message.interactive.button_reply?.title} (${message.interactive.button_reply?.id})`;
      }
      if (message.interactive?.type === "list_reply") {
        return `List: ${message.interactive.list_reply?.title} (${message.interactive.list_reply?.id})`;
      }
      return "Interactive message";
    case "button":
      return `Button: ${message.button?.text || message.button?.payload || ""}`;
    case "image":
      return `Image: ${message.image?.caption || ""} (id: ${message.image?.id})`;
    case "document":
      return `Document: ${message.document?.caption || ""} (id: ${message.document?.id}, filename: ${message.document?.filename})`;
    case "audio":
      return `Audio (id: ${message.audio?.id})`;
    case "video":
      return `Video: ${message.video?.caption || ""} (id: ${message.video?.id})`;
    case "location":
      return `Location: ${message.location?.latitude}, ${message.location?.longitude}`;
    case "contacts":
      return `Contacts: ${message.contacts?.length || 0} contact(s)`;
    default:
      return `Unknown type: ${message.type}`;
  }
}

async function handleTextMessage(message, phoneNumber, contactName) {
  const text = message.text?.body?.trim().toLowerCase() || "";
  const msgId = message.id;

  console.log(`[whatsapp-webhook] Text from ${phoneNumber}: "${text}"`);

  // Simple auto-reply for common keywords
  const autoReplies = {
    "help": "Welcome to Adsbuzz Support! 🤖\n\nAvailable commands:\n• BALANCE - Check your wallet balance\n• DEPOSIT - Get deposit instructions\n• SUPPORT - Contact support team\n• STATUS - Check account status\n\nOr just describe your issue and we'll get back to you.",
    "balance": "To check your balance, please log in to your Adsbuzz dashboard at https://adbuzz.com/user-dashboard/balance",
    "deposit": "To make a deposit:\n1. Go to https://adbuzz.com/user-dashboard/deposits\n2. Choose your payment method\n3. Follow the instructions\n\nMinimum deposit: $10",
    "support": "Our support team will contact you shortly. You can also create a ticket at https://adbuzz.com/user-dashboard/support-tickets",
    "status": "Your account status can be viewed at https://adbuzz.com/user-dashboard/profile",
  };

  let reply = autoReplies[text] || null;

  if (!reply) {
    // Check for partial matches
    for (const [keyword, response] of Object.entries(autoReplies)) {
      if (text.includes(keyword)) {
        reply = response;
        break;
      }
    }
  }

  if (!reply) {
    reply = `Thanks for your message, ${contactName}! 👋\n\nWe've received your inquiry and our team will respond shortly.\n\nFor immediate help, try: HELP, BALANCE, DEPOSIT, SUPPORT, or STATUS.`;
  }

  // Send auto-reply (fire and forget)
  try {
    const { sendWhatsAppMessage } = await import("@/lib/whatsappService.js");
    await sendWhatsAppMessage(phoneNumber, reply);
    console.log(`[whatsapp-webhook] Auto-reply sent to ${phoneNumber}`);
  } catch (error) {
    console.error(`[whatsapp-webhook] Failed to send auto-reply:`, error);
  }
}

async function handleInteractiveMessage(message, phoneNumber, contactName) {
  const interactive = message.interactive;
  if (!interactive) return;

  const msgId = message.id;

  if (interactive.type === "button_reply") {
    const buttonId = interactive.button_reply?.id;
    const buttonTitle = interactive.button_reply?.title;
    console.log(`[whatsapp-webhook] Button reply from ${phoneNumber}: ${buttonTitle} (${buttonId})`);

    await logNotification({
      type: "received",
      channel: "whatsapp",
      phone: phoneNumber,
      message: `Button clicked: ${buttonTitle} (${buttonId})`,
      meta: { msgId, contactName, buttonId, buttonTitle },
    });
  } else if (interactive.type === "list_reply") {
    const listId = interactive.list_reply?.id;
    const listTitle = interactive.list_reply?.title;
    console.log(`[whatsapp-webhook] List reply from ${phoneNumber}: ${listTitle} (${listId})`);

    await logNotification({
      type: "received",
      channel: "whatsapp",
      phone: phoneNumber,
      message: `List selected: ${listTitle} (${listId})`,
      meta: { msgId, contactName, listId, listTitle },
    });
  }
}

async function handleButtonMessage(message, phoneNumber, contactName) {
  const button = message.button;
  if (!button) return;

  const msgId = message.id;
  const buttonText = button.text || button.payload || "Unknown";
  console.log(`[whatsapp-webhook] Button message from ${phoneNumber}: ${buttonText}`);

  await logNotification({
    type: "received",
    channel: "whatsapp",
    phone: phoneNumber,
    message: `Button: ${buttonText}`,
    meta: { msgId, contactName, buttonText },
  });
}
