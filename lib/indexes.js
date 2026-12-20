import clientPromise from "./mongodb";

const DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";

const INDEX_SPECS = [
  {
    collection: "adAccounts",
    index: { uid: 1, unassignedAt: 1, createdAt: -1 },
    options: {},
  },
  {
    collection: "adAccounts",
    index: { metaAccountId: 1 },
    options: { unique: true, sparse: true },
  },
  {
    collection: "adAccounts",
    index: { accountId: 1 },
    options: { unique: true, sparse: true },
  },
  {
    collection: "adAccounts",
    index: { unassignedAt: 1 },
    options: {},
  },
  {
    // Serves the admin ad-accounts list: filtered by unassignedAt, sorted newest-first.
    collection: "adAccounts",
    index: { unassignedAt: 1, createdAt: -1 },
    options: {},
  },
  {
    collection: "metaAdAccounts",
    index: { metaAccountId: 1 },
    options: {},
  },
  {
    collection: "balanceLogs",
    index: { uid: 1, createdAt: -1 },
    options: {},
  },
  {
    collection: "balanceLogs",
    index: { type: 1, createdAt: 1 },
    options: {},
  },
  {
    // Serves type-filtered lists sorted newest-first (insights, balance-logs).
    collection: "balanceLogs",
    index: { type: 1, createdAt: -1 },
    options: {},
  },
  {
    // Serves the user balance-logs page: filtered by uid + type, sorted newest-first.
    collection: "balanceLogs",
    index: { uid: 1, type: 1, createdAt: -1 },
    options: {},
  },
  {
    collection: "deposits",
    index: { uid: 1, createdAt: -1 },
    options: {},
  },
  {
    collection: "deposits",
    index: { status: 1, createdAt: 1 },
    options: {},
  },
  {
    // Serves status-filtered lists sorted newest-first (deposits admin list).
    collection: "deposits",
    index: { status: 1, createdAt: -1 },
    options: {},
  },
  {
    collection: "deposits",
    index: { uid: 1, status: 1 },
    options: {},
  },
  {
    // Serves the ad-accounts topup summary: type-filtered monthly buckets
    // grouped per ad account (Topup This/Last Month + Last Topup Date).
    collection: "balanceLogs",
    index: { type: 1, "metadata.accountId": 1, createdAt: -1 },
    options: {},
  },
  {
    collection: "syncLogs",
    index: { createdAt: -1 },
    options: {},
  },
  {
    collection: "users",
    index: { uid: 1 },
    options: { unique: true },
  },
  {
    // Serves newest-first user lists and paged admin search.
    collection: "users",
    index: { createdAt: -1 },
    options: {},
  },
  {
    collection: "supportTickets",
    index: { status: 1, createdAt: -1 },
    options: {},
  },
  {
    collection: "supportTickets",
    index: { ticketId: 1 },
    options: {},
  },
  {
    collection: "supportTickets",
    index: { uid: 1, createdAt: -1 },
    options: {},
  },
  {
    // Serves per-user notification logs newest-first.
    collection: "notifications",
    index: { uid: 1, createdAt: -1 },
    options: {},
  },
  {
    // Serves unread counts per user.
    collection: "notifications",
    index: { uid: 1, read: 1 },
    options: {},
  },
  {
    // Prevents retries/replayed business events from creating duplicate
    // notification rows for the same recipient.
    collection: "notifications",
    index: { uid: 1, dedupeKey: 1 },
    options: { unique: true, partialFilterExpression: { dedupeKey: { $type: "string" } } },
  },
  {
    collection: "paymentMethods",
    index: { createdAt: -1 },
    options: {},
  },
  {
    collection: "syncLocks",
    index: { name: 1 },
    options: { unique: true },
  },
  {
    collection: "metaSyncJobs",
    index: { status: 1, availableAt: 1, priority: -1, createdAt: 1 },
    options: {},
  },
  {
    collection: "metaSyncJobs",
    index: { expiresAt: 1 },
    options: { expireAfterSeconds: 0 },
  },
  {
    collection: "webhookEvents",
    index: { expiresAt: 1 },
    options: { expireAfterSeconds: 0 },
  },
  {
    collection: "metaSyncState",
    index: { updatedAt: 1 },
    options: {},
  },
  {
    collection: "metaAdAccounts",
    index: { importedAt: 1 },
    options: {},
  },
  {
    collection: "helpCenterCategories",
    index: { slug: 1 },
    options: { unique: true },
  },
  {
    collection: "helpCenterCategories",
    index: { displayOrder: 1 },
    options: {},
  },
  {
    collection: "helpCenterArticles",
    index: { slug: 1 },
    options: { unique: true },
  },
  {
    collection: "helpCenterArticles",
    index: { categoryId: 1, status: 1 },
    options: {},
  },
  {
    collection: "helpCenterArticles",
    index: { status: 1, createdAt: -1 },
    options: {},
  },
  {
    collection: "helpCenterArticles",
    index: { title: "text", description: "text", content: "text" },
    options: {},
  },
  {
    collection: "helpCenterFeedback",
    index: { articleId: 1, userId: 1 },
    options: { unique: true, sparse: true },
  },
  { collection: "chatConversations", index: { conversationId: 1 }, options: { unique: true } },
  { collection: "chatConversations", index: { customerId: 1 }, options: { unique: true } },
  { collection: "chatConversations", index: { assignedStaffId: 1, lastMessageAt: -1 }, options: {} },
  { collection: "chatConversations", index: { status: 1, lastMessageAt: -1 }, options: {} },
  { collection: "chatMessages", index: { conversationId: 1, createdAt: 1 }, options: {} },
  { collection: "chatMessages", index: { conversationId: 1, messageType: 1, createdAt: -1 }, options: {} },
  { collection: "chatMessages", index: { messageId: 1 }, options: { unique: true } },
  { collection: "chatMessages", index: { senderId: 1, createdAt: -1 }, options: {} },
  { collection: "chatMessages", index: { clientId: 1 }, options: { unique: true, sparse: true } },
  { collection: "chatCalls", index: { conversationId: 1, createdAt: -1 }, options: {} },
  { collection: "chatCalls", index: { callId: 1 }, options: { unique: true } },
  { collection: "chatAttachments", index: { _id: 1 }, options: {} },
  // Internal (Admin/Staff) chat — strictly separate from customer chat.
  { collection: "internalConversations", index: { key: 1 }, options: { unique: true } },
  { collection: "internalConversations", index: { participants: 1, lastMessageAt: -1 }, options: {} },
  { collection: "internalMessages", index: { conversationId: 1, createdAt: 1 }, options: {} },
  { collection: "internalMessages", index: { conversationId: 1, messageType: 1, createdAt: -1 }, options: {} },
  { collection: "internalMessages", index: { messageId: 1 }, options: { unique: true } },
  { collection: "internalMessages", index: { "attachments.id": 1 }, options: {} },
  { collection: "internalMessages", index: { clientId: 1 }, options: { unique: true, sparse: true } },
  { collection: "internalCalls", index: { callId: 1 }, options: { unique: true } },
  { collection: "internalCalls", index: { conversationId: 1, createdAt: -1 }, options: {} },
  // Ad Account Requests: per-customer history, admin status/platform filters.
  { collection: "adAccountRequests", index: { customerId: 1, createdAt: -1 }, options: {} },
  { collection: "adAccountRequests", index: { status: 1, createdAt: -1 }, options: {} },
  { collection: "adAccountRequests", index: { platform: 1, status: 1 }, options: {} },
  // Notices: admin dashboard filters + customer eligibility (priority-sorted
  // published feed) + revision lookup.
  { collection: "notices", index: { status: 1, createdAt: -1 }, options: {} },
  { collection: "notices", index: { type: 1, status: 1 }, options: {} },
  { collection: "notices", index: { status: 1, priorityRank: -1, publishedAt: -1 }, options: {} },
  { collection: "notices", index: { audienceType: 1, targetCustomerIds: 1 }, options: {} },
  { collection: "notices", index: { revisionOf: 1 }, options: {} },
  // Per-customer delivery/read/acknowledgement state. The compound unique
  // index is what makes concurrent read/ack upserts safe and duplicate-free.
  { collection: "noticeRecipients", index: { noticeId: 1, uid: 1 }, options: { unique: true } },
  { collection: "noticeRecipients", index: { uid: 1, deliveredAt: -1 }, options: {} },
  { collection: "noticeRecipients", index: { noticeId: 1, readAt: 1 }, options: {} },
  { collection: "noticeRecipients", index: { noticeId: 1, acknowledgedAt: 1 }, options: {} },
  // Advertising module (isolated collections). ESR order:
  // assignments — customer access checks filter uid + active, then sort newest-first.
  { collection: "adAdvertisingAssignments", index: { uid: 1, active: 1, createdAt: -1 }, options: {} },
  // account lookups by meta account id (newest assignment first).
  { collection: "adAdvertisingAssignments", index: { metaAccountId: 1, createdAt: -1 }, options: {} },
  // create-time existence check for the same customer/account pair.
  { collection: "adAdvertisingAssignments", index: { uid: 1, metaAccountId: 1 }, options: {} },
  // sync logs — "last successful sync" filters status + scope, sorts completedAt.
  { collection: "adAdvertisingSyncLogs", index: { status: 1, scope: 1, completedAt: -1 }, options: {} },
  // paged log table: equality filters (type/status/account), sort by createdAt.
  { collection: "adAdvertisingSyncLogs", index: { type: 1, status: 1, metaAccountId: 1, createdAt: -1 }, options: {} },
  // unfiltered newest-first log list.
  { collection: "adAdvertisingSyncLogs", index: { createdAt: -1 }, options: {} },
  // Client refund claims. Legacy unrelated rows have no uid/status/requestId,
  // so partial unique indexes only cover real claims.
  { collection: "refunds", index: { uid: 1, createdAt: -1 }, options: {} },
  { collection: "refunds", index: { status: 1, createdAt: -1 }, options: {} },
  {
    collection: "refunds",
    index: { requestId: 1 },
    options: { unique: true, partialFilterExpression: { requestId: { $type: "string" } } },
  },
  {
    collection: "refunds",
    index: { uid: 1, idempotencyKey: 1 },
    options: { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } },
  },
  // One wallet deduction log per approved refund.
  {
    collection: "balanceLogs",
    index: { dedupeKey: 1 },
    options: { unique: true, partialFilterExpression: { dedupeKey: { $type: "string" } } },
  },
  // Payment proof binaries for approved refunds.
  { collection: "refundProofs", index: { refundId: 1, uid: 1 }, options: {} },
];

// Route handlers are bundled separately. Keep the one-time init promise on
// globalThis so a single process builds indexes once instead of once per
// bundle. The index specs and idempotent createIndex calls are unchanged.
const initState = (globalThis.__adBuzzIndexInit ||= { promise: null });

export async function initializeIndexes() {
  if (initState.promise) return initState.promise;

  initState.promise = (async () => {
    const client = await clientPromise;
    const db = client.db(DB_NAME);
    // The notification dedupe index changed from sparse to partial so legacy
    // rows with dedupeKey: null never participate in uniqueness checks.
    // Recreate only this index if an older sparse variant already exists.
    try {
      const notificationIndexes = await db.collection("notifications").listIndexes().toArray();
      const dedupeIndex = notificationIndexes.find((index) => index.name === "uid_1_dedupeKey_1");
      if (dedupeIndex && !dedupeIndex.partialFilterExpression) {
        await db.collection("notifications").dropIndex("uid_1_dedupeKey_1");
      }
    } catch (error) {
      console.error("[indexes] Failed to inspect notification dedupe index:", error.message);
    }
    // Index builds are independent: issue them concurrently so cold-start
    // cost is the slowest build, not the sum (matters on remote Atlas).
    await Promise.all(
      INDEX_SPECS.map((spec) =>
        db.collection(spec.collection).createIndex(spec.index, spec.options).catch((err) => {
          console.error(`[indexes] Failed to create index on ${spec.collection}:`, err.message);
        })
      )
    );
    return true;
  })();

  return initState.promise;
}
