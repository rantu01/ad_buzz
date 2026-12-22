# Adsbuzz-এ WhatsApp API ইন্টিগ্রেশন: সম্পূর্ণ ডকুমেন্টেশন

> **নোট:** এই ডকুমেন্টেশনAdsbuzz প্রজেক্টের বর্তমান বাস্তবায়নের ওপর ভিত্তি করে তৈরি করা হয়েছে। সোর্স কোড, API রুট, ডাটাবেস মডেল, এবং UI কম্পোনেন্ট যাচাই করার পর এই লেখা লিখা হয়েছে।

---

## ১. WhatsApp API কি এবং এটি কী কাজ করে?

**WhatsApp Business API** হলো Meta (Facebook) দ্বারা প্রদত্ত একটি প্রোগ্রাম্যাটিক ইন্টারফেস যা ব্যবসা প্রতিষ্ঠানগুলোর সাহায্যে তাদের গ্রাহকদের সাথে WhatsApp-এ স্বয়ংক্রিয়ভাবে যোগাযোগ করতে দেয়। Adsbuzz-এ এই API ব্যবহার করা হয় **সিস্টেম জেনারেটেড নোটিফিকেশন** পাঠাতে—যেমন ডিপোজিট অনুমোদন/প্রত্যাখ্যান, ওয়ালেট ফ্রিজ/রিস্টোর ইত্যাদি।

### প্রধান বৈশিষ্ট্যসমূহ (Features):

| বৈশিষ্ট্য | বিবরণ | বর্তমান অবস্থা |
|-----------|---------|----------------|
| **আউটবাউন্ড মেসেজ পাঠানো** | সিস্টেম থেকে ব্যবহারকারীর ফোন নম্বরে টেক্সট মেসেজ পাঠানো | ✅ সম্পূর্ণ বাস্তবায়িত |
| **ডিপোজিট নোটিফিকেশন** | ডিপোজিট অনুমোদন/প্রত্যাখ্যান হলে স্বয়ংক্রিয় মেসেজ | ✅ কাজ করছে |
| **ওয়ালেট স্টেটস নোটিফিকেশন** | ওয়ালেট ফ্রিজ/আনফ্রিজ হলে মেসেজ | ✅ নতুনভাবে যোগ করা হয়েছে |
| **টেস্ট মেসেজ পাঠানো** | অ্যাডমিন যেকোনো নম্বরে টেস্ট মেসেজ পাঠাতে পারেন | ✅ কাজ করছে |
| **কানেকশন টেস্ট** | API ক্রেডেনশিাল্স বৈধ কিনা যাচাই করা | ✅ নতুনভাবে যোগ করা হয়েছে |
| **ওয়েবহুক (Incoming Messages)** | ব্যবহারকারী থেকে আসা মেসেজ গ্রহণ ও অটো-রিপ্লাই | ✅ নতুনভাবে যোগ করা হয়েছে |
| **নোটিফিকেশন লগ** | সব পাঠানো/প্রাপ্ত/ব্যর্থ মেসেজের ইতিহাস | ✅ কাজ করছে |
| **টেমপ্লেট মেসেজ সাপোর্ট** | Meta-অনুমোদিত টেমপ্লেট ব্যবহার | ❌ বাস্তবায়িত নয় (ফ্রি-ফর্ম টেক্সট ব্যবহার করা হচ্ছে) |

---

## ২. Adsbuzz-এ WhatsApp API কীভাবে ইন্টিগ্রেটেড?

WhatsApp API ইন্টিগ্রেশন Adsbuzz-এ **৩ লেয়ারে** বাস্তবায়িত:

```
┌─────────────────────────────────────────────────────────────┐
│                    PRESENTATION LAYER                        │
│  app/(admin)/admin/whatsapp/page.jsx                         │
│  - সেটিংস ট্যাব: API কনফিগারেশন, ট্রিগার সেটিংস           │
│  - লগস ট্যাব: নোটিফিকেশন ইতিহাস দেখানো                    │
│  - "Test Connection" বাটন, "Send Test Message" বাটন          │
└─────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────┐
│                      API LAYER                               │
│  app/api/admin/whatsapp/route.js          → GET/PUT সেটিংস  │
│  app/api/admin/whatsapp/test/route.js     → টেস্ট মেসেজ    │
│  app/api/admin/whatsapp/logs/route.js     → লগস ফেচ করা    │
│  app/api/admin/whatsapp/connection/route.js → কানেকশন টেস্ট  │
│  app/api/whatsapp/webhook/route.js        → ইনকামিং ওয়েবহুক │
└─────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────┐
│                    SERVICE / DATA LAYER                      │
│  lib/whatsappService.js           → মেসেজ পাঠানো, টেস্ট    │
│  lib/whatsappSettingsModel.js     → ডাটাবেস CRUD, লগিং    │
│  lib/walletModel.js               → ওয়ালেট ফ্রিজে মেসেজ   │
│  app/api/admin/deposits/route.js  → ডিপোজিটে মেসেজ       │
└─────────────────────────────────────────────────────────────┘
```

---

## ৩. অ্যাডমিন প্যানেল থেকে WhatsApp API কনফিগারেশন ও পরিচালনা

### ৩.১ অ্যাক্সেস পাথ
```
Admin Panel → Sidebar → "WhatsApp Notifications"
URL: /admin/whatsapp
```

### ৩.২ সেটিংস ট্যাবের ফিল্ডসমূহ

| ফিল্ড | টাইপ | আবশ্যক? | বর্ণনা |
|--------|-------|----------|---------|
| **Enable WhatsApp Notifications** | Checkbox | না | মাস্টার অন/অফ سوইচ |
| **Phone Number ID** | Text Input | হ্যাঁ | Meta Business Manager-এ পাওয়া যায় (format: `123456789012345`) |
| **Business Account ID (WABA ID)** | Text Input | না | WhatsApp Business Account ID |
| **Access Token** | Textarea | হ্যাঁ | Meta App-এ থেকে Generate করা Permanent Access Token (শুরু হয় `EAA...` দিয়ে) |
| **Deposit Approved / Rejected** | Checkbox | না | ডিপোজিট নোটিফিকেশন অন/অফ (ডিফল্ট: অন) |
| **Account Frozen / Restored** | Checkbox | না | ওয়ালেট ফ্রিজ/রিস্টোর নোটিফিকেশন (ডিফল্ট: অন) |

### ৩.৩ বাটন ও অ্যাকশন

| বাটন | কাজ | এন্ডপয়েন্ট |
|-------|------|-------------|
| **Save Settings** | সেটিংস সেভ + অটো কানেকশন টেস্ট | `PUT /api/admin/whatsapp` |
| **Test Connection** | ম্যানুয়ালি API ক্রেডেনশিয়াল যাচাই | `POST /api/admin/whatsapp/connection` |
| **Send Test Message** | যেকোনো নম্বরে টেস্ট মেসেজ পাঠানো | `POST /api/api/admin/whatsapp/test` |

### ৩.৪ লগস ট্যাব
- সব মেসেজের ইতিহাস দেখায় (Sent, Error, Skipped, Received)
- সময়, ফোন নম্বর, মেসেজ কনটেন্ট, এরর রিজন সহ

---

## ৪. ব্যাকএন্ড ওয়ার্কফ্লো, API এন্ডপয়েন্ট, ডাটাবেস ও মেসেজ ডেলিভারি প্রসেস

### ৪.১ ডাটাবেস কনফিগারেশন

**Collection: `whatsappSettings`** (সিঙ্গল গ্লোবাল ডকুমেন্ট, `_id: "global"`)

```javascript
{
  _id: "global",
  enabled: true,                    // মাস্টার টগল
  phoneNumberId: "123456789012345", // Meta Phone Number ID
  businessAccountId: "987654321098765", // WABA ID (অপশনাল)
  accessToken: "EAA...",            // Meta Access Token (এনক্রিপ্টেড না, সিক্রেট)
  notifyOnDeposit: true,            // ডিপোজিট নোটিফিকেশন
  notifyOnBalanceFreeze: true,      // ওয়ালেট ফ্রিজ নোটিফিকেশন
  updatedAt: ISODate("2025-01-15T10:30:00Z")
}
```

**Collection: `notificationLogs`** (প্রতিটি মেসেজের জন্য এক ডকুমেন্ট)

```javascript
{
  _id: ObjectId,
  type: "sent" | "error" | "skipped" | "received" | "webhook",
  channel: "whatsapp",
  phone: "+8801XXXXXXXXX",      // প্রাপক/প্রেরক নম্বর
  message: "মেসেজ কনটেন্ট...",  // পাঠানো/প্রাপ্ত মেসেজ
  reason: "এরর মেসেজ (যদি থাকে)",
  meta: { msgId: "wamid.xxx", ... }, // Meta রেসপন্স বা অতিরিক্ত ডেটা
  createdAt: ISODate("2025-01-15T10:30:00Z")
}
```

**Model File:** `lib/whatsappSettingsModel.js`
- `getWhatsAppSettings()` — গ্লোবাল সেটিংস ফেচ
- `updateWhatsAppSettings(updates)` — আপডেট (upsert)
- `logNotification(entry)` — লগ ইনসার্ট
- `getNotificationLogs(limit)` — সাম্প্রতিক লগস
- `getNotificationLogsByUid(uid, limit)` — নির্দিষ্ট ইউজারের লগস

### ৪.২ মূল API এন্ডপয়েন্টসমূহ

| মেথড | পাথ | আথেন্টিকেশন | বর্ণনা |
|------|------|--------------|---------|
| `GET` | `/api/admin/whatsapp` | অ্যাডমিন (কুকি-ভিত্তিক) | সেটিংস ফেচ (accessToken মুছে) |
| `PUT` | `/api/admin/whatsapp` | অ্যাডমিন | সেটিংস আপডেট + অটো কানেকশন টেস্ট |
| `POST` | `/api/admin/whatsapp/test` | অ্যাডমিন | টেস্ট মেসেজ পাঠানো |
| `GET` | `/api/admin/whatsapp/logs` | অ্যাডমিন | নোটিফিকেশন লগস ফেচ |
| `POST` | `/api/admin/whatsapp/connection` | অ্যাডমিন | ম্যানুয়াল কানেকশন টেস্ট |
| `GET` | `/api/whatsapp/webhook` | পাবলিক (Meta verify token) | Webhook verification challenge |
| `POST` | `/api/whatsapp/webhook` | পাবলিক (X-Hub-Signature) | ইনকামিং মেসেজ/ইভেন্ট গ্রহণ |

### ৪.৩ মেসেজ পাঠানোর প্রসেস (Outbound Flow)

```
User Action (Deposit Approve / Wallet Freeze / Test Send)
        ↓
app/api/admin/deposits/route.js  OR  lib/walletModel.js  OR  Test Button
        ↓
lib/whatsappService.js → sendWhatsAppMessage(phone, message)
        ↓
1. getWhatsAppSettings() → সেটিংস চেক (enabled? phoneNumberId? accessToken?)
        ↓
2. formatPhone(phone) → বাংলাদেশি ফরম্যাটে কনভার্ট (+880XXXXXXXXXX)
        ↓
3. POST https://graph.facebook.com/v22.0/{phoneNumberId}/messages
   Headers: Authorization: Bearer {accessToken}
   Body: { messaging_product: "whatsapp", to: "+8801...", type: "text", text: { body: "..." } }
        ↓
4. Meta Response পার্স:
   - Success: { messages: [{ id: "wamid.xxx" }] } → Log type="sent"
   - Error: { error: { message: "...", code: ... } } → Log type="error"
   - Disabled/Not Configured → Log type="skipped"
        ↓
5. logNotification() → notificationLogs কলোকশনে সেভ
        ↓
6. Return { success: true/false, msgId/error }
```

**সার্ভিস ফাংশনস (`lib/whatsappService.js`):**

| ফাংশন | প্যারামিটারস | রিটার্ন | ব্যবহারের জায়গা |
|----------|---------------|---------|-----------------|
| `sendWhatsAppMessage(phone, message)` | phone, message | `{success, msgId/error}` | কোর ফাংশন |
| `sendDepositApproved(phone, userName, amount, balance, options)` | ফোন, নাম, টাকা, ব্যালেন্স | `sendWhatsAppMessage` রিটার্ন | ডিপোজিট অনুমোদন |
| `sendDepositRejected(phone, userName, amount, reason, options)` | ফোন, নাম, টাকা, কারণ | `sendWhatsAppMessage` রিটার্ন | ডিপোজিট প্রত্যাখ্যান |
| `sendWalletFrozen(phone, userName, reason, balance, options)` | ফোন, নাম, কারণ, ব্যালেন্স | `sendWhatsAppMessage` রিটার্ন | ওয়ালেট ফ্রিজ |
| `sendWalletUnfrozen(phone, userName, balance, options)` | ফোন, নাম, ব্যালেন্স | `sendWhatsAppMessage` রিটার্ন | ওয়ালেট আনফ্রিজ |
| `testWhatsAppConnection()` | (কোনো নয়) | `{success, message, data?}` | কানেকশন টেস্ট |

### ৪.৪ ফোন নম্বর ফরম্যাটিং (`formatPhone` ফাংশন)

```javascript
function formatPhone(phone) {
  let cleaned = phone.replace(/[^\d+]/g, ""); // শুধু ডিজিট এবং +
  if (!cleaned.startsWith("+")) {
    if (cleaned.startsWith("880")) cleaned = `+${cleaned}`;      // 8801xxxxxxxxx → +8801xxxxxxxxx
    else if (cleaned.startsWith("0")) cleaned = `+88${cleaned}`; // 01xxxxxxxxx → +8801xxxxxxxxx
    else cleaned = `+${cleaned}`;                                // 1xxxxxxxxx → +1xxxxxxxxx
  }
  return cleaned;
}
```

> **নোট:** বর্তমানে এটি বাংলাদেশ (+880) অপ্টিমাইজড। আন্তর্জাতিক নম্বরের জন্য `+` প্রিফিক্স ছাড়া রয়ে যাবে।

---

## ৫. মেসেজ পাঠানো, গ্রহণ ও হ্যান্ডলিং

### ৫.১ আউটবাউন্ড মেসেজ টেমপ্লেটসমূহ

**১. ডিপোজিট অনুমোদন:**
```
✅ *Deposit Approved*

Hi {userName},

Your deposit of *{amountLabel}* has been approved and credited to your wallet.

Current Balance: *{balanceLabel}*

Thank you for choosing Adsbuzz!
```

**২. ডিপোজিট প্রত্যাখ্যান:**
```
❌ *Deposit Rejected*

Hi {userName},

Your deposit request of *{amountLabel}* has been rejected.

Reason: {reason || "Not specified"}

Please contact support for more information.
```

**৩. ওয়ালেট ফ্রিজ (নতুন):**
```
🔒 *Account Frozen*

Hi {userName},

Your Adsbuzz account has been temporarily frozen.

Reason: {reason || "Not specified"}

Current Balance: *{balanceLabel}*

Please contact support for assistance.
```

**৪. ওয়ালেট আনফ্রিজ/রিস্টোর (নতুন):**
```
✅ *Account Restored*

Hi {userName},

Your Adsbuzz account has been restored and is now active.

Current Balance: *{balanceLabel}*

You can resume using all services normally.

Thank you for choosing Adsbuzz!
```

### ৫.২ ইনবাউন্ড মেসেজ হ্যান্ডলিং (Webhook)

**Webhook URL:** `https://your-domain.com/api/whatsapp/webhook`

**Verification (GET):**
- Meta পাঠায়: `hub.mode=subscribe`, `hub.verify_token`, `hub.challenge`
- সিস্টেম যাচায়: `hub.verify_token === process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN`
- মিললে `challenge` রিটার্ন (200 OK), নাহলে 403

**Event Processing (POST):**

```javascript
// Payload Structure:
{
  "object": "whatsapp_business_account",
  "entry": [{
    "id": "WABA_ID",
    "changes": [{
      "field": "messages",
      "value": {
        "messaging_product": "whatsapp",
        "metadata": { "display_phone_number": "...", "phone_number_id": "..." },
        "contacts": [{ "profile": { "name": "User Name" }, "wa_id": "8801XXXXXXXXX" }],
        "messages": [{ ...message object... }]
      }
    }]
  }]
}
```

**সাপোর্টেড মেসেজ টাইপ:**
| টাইপ | হ্যান্ডলিং | উদাহরণ |
|------|-----------|---------|
| `text` | কীওয়ার্ড ভিত্তিক অটো-রিপ্লাই | "help", "balance", "deposit" |
| `interactive` (button_reply) | বাটন আইডি/টাইটেল লগ | "CONFIRM", "CANCEL" |
| `interactive` (list_reply) | লিস্ট সিলেকশন আইডি/টাইটেল লগ | "OPTION_1" |
| `button` (লিগেসি) | বাটন টেক্সট/পেলোড লগ | "Yes", "No" |
| `image`, `document`, `audio`, `video` | মিডিয়া আইডি, ক্যাপশন লগ | — |
| `location` | ল্যাট/লং লগ | — |
| `contacts` | কন্টাক্ট সংখ্যা লগ | — |

**অটো-রিপ্লাই কীওয়ার্ডস:**
| কীওয়ার্ড | রিপ্লাই |
|----------|---------|
| `help` | হেল্প মেনু + কমান্ড লিস্ট |
| `balance` | ব্যালেন্স চেক করার লিংক |
| `deposit` | ডিপোজিট ইনস্ট্রাকশন + লিংক |
| `support` | সাপোর্ট টিকেট লিংক |
| `status` | প্রোফাইল স্ট্যাটাস লিংক |
| (অন্যান্য) | ডিফল্ট: "Thanks for your message, our team will respond shortly..." |

---

## ৬. ওয়েবহুক কনফিগারেশন ও ইনকামিং ইভেন্ট প্রসেসিং

### ৬.১ Meta Developer Console-এ সেটআপ

১. **Meta App Dashboard** → WhatsApp → Configuration
২. **Webhooks** সেকশনে:
   - **Callback URL:** `https://your-domain.com/api/whatsapp/webhook`
   - **Verify Token:** `.env` ফাইলে সেট করা `WHATSAPP_WEBHOOK_VERIFY_TOKEN` এর মান
   - **Fields:** `messages` (টিক দিন)
৩. **Save** → Meta verification request পাঠাবে → সিস্টেম 200 OK রিটার্ন করলে সাবস্ক্রিপশন কনফার্ম

### ৬.২ সিগনেচার ভেরিফিকেশন (Security)

```javascript
// app/api/whatsapp/webhook/route.js
const appSecret = await getAppSecret(); // Meta App Secret (env বা metaSettings থেকে)
const signature = request.headers.get("x-hub-signature-256");
verifyWebhookSignature(rawBody, signature, appSecret); // HMAC-SHA256 যাচাই
```

> **গুরুত্বপূর্ণ:** `META_APP_SECRET` এনভে সেট থাকা উচিত, অথবা Meta API Settings-এ `appSecret` কনফিগার করা থাকতে হবে।

### ৬.৩ ইনকামিং ইভেন্ট প্রসেসিং ফ্লো

```
Meta WhatsApp Server
        ↓ (HTTPS POST)
/api/whatsapp/webhook (GET verification → POST processing)
        ↓
verifyWebhookSignature() → সিগনেচার যাচাই
        ↓
JSON.parse(rawBody) → payload
        ↓
logNotification({ type: "webhook", meta: payload }) → র আ লগ
        ↓
processWebhookPayload(payload)
        ↓
প্রতিটি entry → changes → field === "messages"
        ↓
contacts Map বানানো (wa_id → contact info)
        ↓
প্রতিটি message → processIncomingMessage(message, contact, metadata)
        ↓
message.type অনুযায়ী:
  - text → handleTextMessage() → কীওয়ার্ড ম্যাচ → sendWhatsAppMessage(অটো-রিপ্লাই)
  - interactive → handleInteractiveMessage() → লগ মাত্র
  - button → handleButtonMessage() → লগ মাত্র
  - others → লগ মাত্র
        ↓
logNotification({ type: "received", ... }) → 받은 মেসেজ লগ
```

---

## ৭. অথেন্টিকেশন, অ্যাক্সেস পারমিশন ও এরর হ্যান্ডলিং

### ৭.১ অ্যাডমিন API অথেন্টিকেশন

সব `/api/admin/whatsapp/*` রুটে **অ্যাডমিন অথেন্টিকেশন** লাগে:
- Firebase ID Token (HttpOnly Cookie `auth_token` বা `Authorization: Bearer` হেডার)
- `requireAdmin(request, permissions, action)` কল করে যাচাই
- পারমিশন: কোনো নির্দিষ্ট পারমিশন চেক করা হয়নি (শুধু অ্যাডমিন রোল চেক)

### ৭.২ ওয়েবহুক অথেন্টিকেশন

| মেথড | অথেন্টিকেশন |
|------|--------------|
| `GET` (Verification) | `hub.verify_token` === `WHATSAPP_WEBHOOK_VERIFY_TOKEN` |
| `POST` (Events) | `X-Hub-Signature-256` HMAC-SHA256 verification with `META_APP_SECRET` |

### ৭.৩ এরর হ্যান্ডলিং কৌশল

| পরিস্থিতি | হ্যান্ডলিং | লগ টাইপ |
|------------|-----------|---------|
| WhatsApp ডিসেবলড (`enabled: false`) | মেসেজ পাঠায় না, `{success: false, skipped: true}` রিটার্ন | `skipped` |
| Phone Number ID বা Access Token নেই | মেসেজ পাঠায় না, `{success: false, error: "WhatsApp API not configured"}` | `error` |
| Meta API Error (invalid token, rate limit, etc.) | `{success: false, error: data.error.message}` | `error` |
| Network/Timeout Error | `{success: false, error: err.message}` | `error` |
| Webhook Signature Invalid | 401 Unauthorized, লগ `error` | `error` |
| Webhook JSON Parse Error | 400 Bad Request, লগ `error` | `error` |

**নন-ব্লকিং ডিজাইন:** সব WhatsApp অপারেশন `catch(() => {})` দিয়ে র‍্যাপড থাকে যাতে মেইন বიზনেস লজিক (ডিপোজিট অনুমোদন, ওয়ালেট ফ্রিজ) কখনও ফেল না করে।

---

## ৮. বর্তমান ফিচার স্ট্যাটাস: কী কাজ করছে, কী নেই

| ফিচার | স্ট্যাটাস | বিস্তারিত |
|---------|----------|----------|
| **API কনফিগারেশন (Phone Number ID, Access Token, WABA ID)** | ✅ **সম্পূর্ণ** | অ্যাডমিন প্যানেল থেকে সেভ/আপডেট |
| **মাস্টার Enable/Disable টগল** | ✅ **সম্পূর্ণ** | সব নোটিফিকেশন একসাথে বন্ধ/চালু |
| **ডিপোজিট অনুমোদন নোটিফিকেশন** | ✅ **সম্পূর্ণ** | `app/api/admin/deposits/route.js`-এ ইন্টিগ্রেটেড |
| **ডিপোজিট প্রত্যাখ্যান নোটিফিকেশন** | ✅ **সম্পূর্ণ** | বলে আপ |
| **ওয়ালেট ফ্রিজ নোটিফিকেশন** | ✅ **নতুন যোগ করা হয়েছে** | `lib/walletModel.js`-এ `setWalletFrozen()`-এ ইন্টিগ্রেটেড |
| **ওয়ালেট আনফ্রিজ/রিস্টোর নোটিফিকেশন** | ✅ **নতুন যোগ করা হয়েছে** | বলে আপ |
| **টেস্ট মেসেজ পাঠানো** | ✅ **সম্পূর্ণ** | UI-তে "Send Test Message" বাটন |
| **কানেকশন টেস্ট (Auto on Save)** | ✅ **নতুন যোগ করা হয়েছে** | Access Token/Phone Number ID বদলে সেভ করলে অটো রান |
| **কানেকশন টেস্ট (Manual Button)** | ✅ **নতুন যোগ করা হয়েছে** | UI-তে "Test Connection" বাটন + ডিটেইলড রেজাল্ট |
| **নোটিফিকেশন লগস (Sent/Error/Skipped)** | ✅ **সম্পূর্ণ** | Logs ট্যাবে পেজিনেশনসহ দেখানো |
| **Webhook Verification (GET)** | ✅ **নতুন যোগ করা হয়েছে** | Meta চ্যালেঞ্জ রেসপন্স |
| **Incoming Text Message + Auto-Reply** | ✅ **নতুন যোগ করা হয়েছে** | কীওয়ার্ড ভিত্তিক (help, balance, deposit, support, status) |
| **Incoming Interactive (Button/List) Logging** | ✅ **নতুন যোগ করা হয়েছে** | লগ মাত্র, কোনো অ্যাকশন নেই |
| **Incoming Media/Location/Contacts Logging** | ✅ **নতুন যোগ করা হয়েছে** | লগ মাত্র |
| **Template Message Support** | ❌ **নেই** | বর্তমানে ফ্রি-ফর্ম টেক্সট ব্যবহার; ২৪ ঘণ্টার বাইরে টেমপ্লেট লাগে |
| **Media Message Sending (Image/Document/Video)** | ❌ **নেই** | শুধু `type: "text"` সাপোর্টেড |
| **Message Status Callback (Delivered/Read)** | ❌ **নেই** | Webhook-এ `statuses` ফিল্ড হ্যান্ডল করা নেই |
| **Rate Limiting / Retry Logic** | ❌ **নেই** | Meta 429 এরর হলে রিট্রাই নেই |
| **End-to-End Encryption Verification** | ❌ **নেই** | Meta E2EE নোটিফিকেশন হ্যান্ডল না |
| **Multi-language Template Support** | ❌ **নেই** | শুধু ইংরেজি/বাংলা মিশ্রিত হার্ডকোডেড টেক্সট |

---

## ৯. ব্যাবহারিক উদাহরণ: প্রতিটি ফিচার কীভাবে কাজ করে

### উদাহরণ ১: অ্যাডমিন প্রথমবার WhatsApp কনফিগার করছেন

**স্টেপস:**
১. `/admin/whatsapp` যান
২. **Enable WhatsApp Notifications** চেকবক্স অন করুন
৩. **Phone Number ID:** `123456789012345` (Meta Business Manager → WhatsApp → Phone Numbers থেকে পান)
৪. **Access Token:** `EAA...` (Meta App → WhatsApp → API Setup → Permanent Token জেনারেট করুন)
৫. **Business Account ID (WABA ID):** `987654321098765` (ঐচ্ছিক)
৬. **Save Settings** ক্লিক করুন
৭. সিস্টেম অটোমেটিক্যালি **Test Connection** চালাবে
   - সফল হলে: "Connection Successful" + ভেরিফাইড নাম, ডিসপ্লে ফোন, কোয়ালিটি রেটিং দেখাবে
   - ব্যর্থ হলে: এরর মেসেজ দেখাবে (Invalid token, Wrong Phone Number ID, ইত্যাদি)

### উদাহরণ ২: ব্যবহারকারীর ডিপোজিট অনুমোদন হলে মেসেজ যাওয়া

**ফ্লো:**
১. অ্যাডমিন `/admin/deposits` এ যান → পেন্ডিং ডিপোজিট দেখুন
২. "Approve" বাটন চাপুন
৩. `PATCH /api/admin/deposits` কল হয়
৪. `creditUserBalance()` → ইউজারের ব্যালেন্স আপডেট
৫. `sendDepositApproved(user.phoneNumber, userName, amount, balance, {amountLabel, balanceLabel})` কল হয়
৬. `sendWhatsAppMessage()` → Meta Graph API-তে POST
৭. সফল হলে: `notificationLogs`-এ `type: "saved"` এন্ট্রি
৮. ব্যবহারকারী WhatsApp-এ মেসেজ পান:
```
✅ *Deposit Approved*

Hi রহিম,

Your deposit of *$50.00* has been approved and credited to your wallet.

Current Balance: *$150.00*

Thank you for choosing Adsbuzz!
```

### উদাহরণ ৩: অ্যাডমিন ব্যবহারকারীর ওয়ালেট ফ্রিজ করলেই মেসেজ যাওয়া

**ফ্লো:**
১. অ্যাডমিন `/admin/wallets` → নির্দিষ্ট ইউজার → "Freeze Wallet"
২. `PATCH /api/admin/wallets/{uid}` with `{action: "set_status", status: "frozen", reason: "Suspicious activity"}`
৩. `setWalletFrozen({ uid, frozen: true, actor, reason })` এক্সিকিউট হয়
৪. ইউজারের `accountStatus: "frozen"`, `isFrozen: true` সেট হয়
৫. ব্যালেন্স লগ তৈরি হয়
৬. **নতুন:** WhatsApp নোটিফিকেশন চেক → `wsSettings.notifyOnBalanceFreeze !== false` এবং `user.phoneNumber` থাকলে:
   - `sendWalletFrozen(phone, userName, reason, balance)` কল হয় (নন-ব্লকিং)
৭. ব্যবহারকারী মেসেজ পান:
```
🔒 *Account Frozen*

Hi রহিম,

Your Adsbuzz account has been temporarily frozen.

Reason: Suspicious activity

Current Balance: *$150.00*

Please contact support for assistance.
```

### উদাহরণ ৪: "Test Connection" বাটন চাপলে কী হয়

**স্টেপস:**
১. অ্যাডমিন Phone Number ID এবং Access Token সেভ করেছেন (ওথবা আগে থেকে আছে)
২. UI-তে "Test Connection" বাটন ইনেবল্ড থাকে
৩. বাটন চাপলে `POST /api/admin/whatsapp/connection`
৪. `testWhatsAppConnection()` রান হয়:
   - `GET https://graph.facebook.com/v22.0/{phoneNumberId}?fields=id,verified_name,display_phone_number,quality_rating,code_verification_status`
   - Authorization: Bearer {accessToken}
৫. রেসপন্স অনুযায়ী UI আপডেট:
   - **সফল:** সবুজ বক্সে "Connection Successful" + ডিটেইলস
   - **ব্যর্থ:** লাল বক্সে "Connection Failed" + এরর মেসেজ

### উদাহরণ ৫: ব্যবহারকারী "HELP" লিখে পাঠালে অটো-রিপ্লাই

**ফ্লো:**
১. ব্যবহারকারী WhatsApp-এ Adsbuzz বিজনেস নম্বরে "HELP" লিখে পাঠান
২. Meta Webhook `POST /api/whatsapp/webhook` কল করে
৩. সিগনেচার ভেরিফাই → JSON পার্স → `processWebhookPayload()`
৪. `message.type === "text"` → `handleTextMessage()`
৫. `text.toLowerCase().trim() === "help"` → `autoReplies["help"]` মেসেজ সিলেক্ট
৬. `sendWhatsAppMessage(userPhone, reply)` কল হয় (নন-ব্লকিং)
৭. ব্যবহারকারী রিপ্লাই পান:
```
Welcome to Adsbuzz Support! 🤖

Available commands:
• BALANCE - Check your wallet balance
• DEPOSIT - Get deposit instructions
• SUPPORT - Contact support team
• STATUS - Check account status

Or just describe your issue and we'll get back to you.
```
৮. ইনকামিং মেসেজ `notificationLogs`-এ `type: "received"` সেভ হয়

### উদাহরণ ৬: টেস্ট মেসেজ পাঠানো (কোনো নম্বরে)

**স্টেপস:**
১. UI-তে "Send Test Message" বাটন চাপুন
২. SweetAlert মডাল খুলবে: ফোন নম্বর + মেসেজ লিখুন
৩. "Send" চাপলে `POST /api/admin/whatsapp/test` with `{phone, message}`
৪. `sendWhatsAppMessage(phone, message)` এক্সিকিউট
৫. রিজাল্ট: সফল হলে "Message sent!" + `msgId`, ব্যর্থ হলে এরর
৬. লগস ট্যাবে `type: "sent"` এন্ট্রি দেখাবে

---

## ১০. কোড স্ট্রাকচার ও ফাইল রেফারেন্স (Quick Reference)

```
lib/
├── whatsappSettingsModel.js      # DB CRUD + Logging
├── whatsappService.js            # Core Service: send, test, templates
├── walletModel.js                # setWalletFrozen() → WhatsApp notify integration
└── webhookAuth.js                # Signature verification (shared with Meta)

app/api/admin/whatsapp/
├── route.js                      # GET/PUT settings + auto connection test
├── test/route.js                 # POST test message
├── logs/route.js                 # GET notification logs
└── connection/route.js           # POST manual connection test

app/api/whatsapp/
└── webhook/route.js              # GET verify + POST incoming events

app/(admin)/admin/whatsapp/
└── page.jsx                      # Admin UI: Settings + Logs tabs
```

---

## ১১. পরিবেশ ভেরিয়েবল (Environment Variables)

`.env` ফাইলে নিচের ভেরিয়েবলগুলো সেট রাখুন:

```env
# MongoDB
MONGODB_URI=mongodb+srv://user:pass@cluster.mongodb.net/ad_buzz
MONGODB_DB_NAME=ad_buzz

# Meta WhatsApp Webhook
WHATSAPP_WEBHOOK_VERIFY_TOKEN=your_strong_random_token_here
META_APP_SECRET=your_meta_app_secret_here  # Webhook signature verification এর জন্য

# Meta API (ঐচ্ছিক - অ্যাডমিন প্যানেল থেকে সেট করা হয়)
# META_ACCESS_TOKEN=...
# META_PHONE_NUMBER_ID=...
# META_BUSINESS_MANAGER_ID=...
```

> **সিকিউরিটি নোট:** `WHATSAPP_WEBHOOK_VERIFY_TOKEN` এবং `META_APP_SECRET` অবশ্যস্টরং এবং গোপনীয় রাখুন। এই মানগুলো কখনো ক্লায়েন্ট-সাইডে এক্সপোজ করবেন না।

---

## ১২. ভবিষ্যতে উন্নতির সুযোগ (Future Enhancements)

১. **Template Message Support** — Meta-অনুমোদিত টেমপ্লেট ব্যবহার (২৪ ঘণ্টার বাইরে মেসেজ পাঠানোর জন্য বাধ্যতামূলক)
২. **Media Message Sending** — ছবি, ডকুমেন্ট, ভিডিও পাঠানোর সাপোর্ট
৩. **Delivery/Read Receipts** — `statuses` ওয়েবহুক হ্যান্ডলিং (delivered, read, failed)
৪. **Rate Limit Handling** — 429 এরর হলে এক্সপোনেনশিয়াল ব্যাকঅফ ও রিট্রাই
৫. **Multi-language Templates** — বাংলা/ইংরেজি/অন্যান্য ভাষা সাপোর্ট
৬. **Opt-out/Unsubscribe Handling** — ব্যবহারকারীর "STOP" মেসেজ হ্যান্ডলিং
৭. **Rich Interactive Messages** — বাটন, লিস্ট, ক্যাটালগ মেসেজ পাঠানো
৮. **Analytics Dashboard** — ডেলিভারি রেট, রিড রেট, রেসপন্স টাইম মেট্রিক্স

---

## ১৩. সারামশ

Adsbuzz-এর WhatsApp API ইন্টিগ্রেশন **প্রোডাকশন-রেডি** অবস্থায় আছে নিচের ক্ষমতাগুলোর সাথে:

✅ **আউটবাউন্ড নোটিফিকেশন:** ডিপোজিট অনুমোদন/প্রত্যাখ্যান, ওয়ালেট ফ্রিজ/রিস্টোর  
✅ **ক্রেডেনশিয়াল ম্যানেজমেন্ট:** অ্যাডমিন প্যানেল থেকে সিকিউর কনফিগারেশন  
✅ **কানেকশন ভ্যালিডেশন:** সেভ সময় অটো টেস্ট + ম্যানুয়াল টেস্ট বাটন  
✅ **কম্প্রিহেনসিভ লগিং:** সব মেসেজ (সফল/ব্যর্থ/স্কিপ/প্রাপ্ত) ট্র্যাক করা যায়  
✅ **ইনকামিং মেসেজ হ্যান্ডলিং:** ওয়েবহুক ভেরিফিকেশন, সিগনেচার ভ্যালিডেশন, অটো-রিপ্লাই  
✅ **নন-ব্লকিং আর্কিটেকচার:** WhatsApp ফেল করলেও মূল বিজনেস লজিক প্রভাবিত হয় না  

এই ডকুমেন্টেশনทিমের যেকোনো সদস্যকে WhatsApp সিস্টেম বুঝতে, মেইনটেইন করতে এবং এক্সটেনড করতে সাহায্য করবে।

---

*ডকুমেন্টেশন তৈরি: Adsbuzz Development Team*  
*সহায়তা পাওয়া যায়: সোর্স কোড রিভিউ, লাইভ টেস্টিং, এবং Meta WhatsApp Business API ডকুমেন্টেশন থেকে*