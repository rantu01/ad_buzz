import { createHash, randomUUID } from "node:crypto";
import clientPromise from "./mongodb";

const DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";
const COLLECTION = "metaSyncJobs";
const JOB_LEASE_MS = 5 * 60 * 1000;
const MAX_JOB_ATTEMPTS = 5;

function jobKey(type, metaAccountId, uid, rangeInput) {
  if (type === "account") return `account:${metaAccountId}`;
  if (type === "customer_overview") {
    const rangeKey = createHash("sha256").update(JSON.stringify(rangeInput || {})).digest("hex").slice(0, 20);
    return `customer_overview:${uid}:${rangeKey}`;
  }
  if (type === "admin_overview") {
    const rangeKey = createHash("sha256").update(JSON.stringify(rangeInput || {})).digest("hex").slice(0, 20);
    return `admin_overview:${rangeKey}`;
  }
  return type;
}

export async function enqueueMetaSyncJob({
  type,
  source,
  metaAccountId = null,
  uid = null,
  rangeInput = null,
  priority = 0,
  fields = [],
  forceNow = false,
}) {
  if (!["full_reconcile", "spend_sync", "account", "customer_overview", "admin_overview", "overview_ledger"].includes(type)) {
    throw new Error(`Unsupported Meta sync job type: ${type}`);
  }
  const normalizedId = metaAccountId
    ? (String(metaAccountId).startsWith("act_") ? String(metaAccountId) : `act_${String(metaAccountId)}`)
    : null;
  if (type === "account" && !normalizedId) throw new Error("metaAccountId is required for account sync jobs");
  if (type === "customer_overview" && !uid) throw new Error("uid is required for customer overview jobs");

  const cleanFields = Array.isArray(fields)
    ? [...new Set(fields.map((f) => String(f || "").trim()).filter(Boolean))].slice(0, 20)
    : [];

  const now = new Date();
  const key = jobKey(type, normalizedId, uid, rangeInput);
  const client = await clientPromise;
  const jobs = client.db(DB_NAME).collection(COLLECTION);

  const updateFieldsBlock = cleanFields.length > 0
    ? { $addToSet: { changedFields: { $each: cleanFields } } }
    : {};

  try {
    // Preserve backoff `availableAt` when a retryable job is already deferred
    // unless `forceNow` is requested manually, so webhook storms cannot bypass
    // rate-limit cooldowns.
    const existing = type === "account" && !forceNow
      ? await jobs.findOne({ _id: key }, { projection: { status: 1, availableAt: 1 } })
      : null;
    const preserveAvailableAt =
      existing?.status === "pending" &&
      existing?.availableAt &&
      new Date(existing.availableAt).getTime() > now.getTime();

    await jobs.updateOne(
      { _id: key, status: { $ne: "running" } },
      {
        $set: {
          type,
          source,
          metaAccountId: normalizedId,
          uid,
          rangeInput,
          priority,
          status: "pending",
          availableAt: preserveAvailableAt ? new Date(existing.availableAt) : now,
          updatedAt: now,
          lastError: null,
        },
        $setOnInsert: { createdAt: now, attempts: 0 },
        $inc: { requestCount: 1 },
        $unset: { expiresAt: "" },
        ...updateFieldsBlock,
      },
      { upsert: true }
    );
  } catch (error) {
    if (error?.code !== 11000) throw error;
    const nowRunning = await jobs.updateOne(
      { _id: key, status: "running" },
      {
        $set: { rerunRequested: true, updatedAt: now },
        $inc: { requestCount: 1 },
        ...(cleanFields.length > 0 ? { $addToSet: { rerunChangedFields: { $each: cleanFields } } } : {}),
      }
    );
    if (nowRunning.modifiedCount === 0) {
      await jobs.updateOne(
        { _id: key, status: { $ne: "running" } },
        {
          $set: {
            type,
            source,
            metaAccountId: normalizedId,
            uid,
            rangeInput,
            priority,
            status: "pending",
            availableAt: now,
            updatedAt: now,
            lastError: null,
          },
          $setOnInsert: { createdAt: now, attempts: 0 },
          $inc: { requestCount: 1 },
          $unset: { expiresAt: "" },
          ...updateFieldsBlock,
        },
        { upsert: true }
      );
    }
  }

  return { queued: true, jobId: key, type, metaAccountId: normalizedId };
}

async function recoverExpiredMetaSyncLeases(jobs, now, extraFilter = {}) {
  await jobs.updateMany(
    { ...extraFilter, status: "running", leaseExpiresAt: { $lte: now }, attempts: { $lt: MAX_JOB_ATTEMPTS } },
    {
      $set: {
        status: "pending",
        availableAt: now,
        lastError: "Worker lease expired; recovered for retry",
        updatedAt: now,
      },
      $unset: { workerId: "", leaseExpiresAt: "", expiresAt: "" },
    }
  );
  await jobs.updateMany(
    { ...extraFilter, status: "running", leaseExpiresAt: { $lte: now }, attempts: { $gte: MAX_JOB_ATTEMPTS } },
    {
      $set: {
        status: "failed",
        failedAt: now,
        lastError: "Worker lease expired after maximum attempts",
        updatedAt: now,
        expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
      },
      $unset: { workerId: "", leaseExpiresAt: "" },
    }
  );
}

export async function claimNextMetaSyncJob({ excludeTypes = [] } = {}) {
  const client = await clientPromise;
  const jobs = client.db(DB_NAME).collection(COLLECTION);
  const now = new Date();
  await recoverExpiredMetaSyncLeases(jobs, now);

  const workerId = randomUUID();
  const filter = { status: "pending", availableAt: { $lte: now } };
  if (Array.isArray(excludeTypes) && excludeTypes.length > 0) {
    filter.type = { $nin: excludeTypes };
  }
  return jobs.findOneAndUpdate(
    filter,
    {
      $set: {
        status: "running",
        workerId,
        startedAt: now,
        leaseExpiresAt: new Date(now.getTime() + JOB_LEASE_MS),
        updatedAt: now,
      },
      $inc: { attempts: 1 },
    },
    { sort: { priority: -1, updatedAt: -1, createdAt: 1 }, returnDocument: "after" }
  );
}

export async function claimNextMetaAccountJob(excludeMetaAccountIds = []) {
  const client = await clientPromise;
  const jobs = client.db(DB_NAME).collection(COLLECTION);
  const now = new Date();
  await recoverExpiredMetaSyncLeases(jobs, now, { type: "account" });

  const workerId = randomUUID();
  const filter = {
    type: "account",
    status: "pending",
    availableAt: { $lte: now },
  };
  if (Array.isArray(excludeMetaAccountIds) && excludeMetaAccountIds.length > 0) {
    filter.metaAccountId = { $nin: excludeMetaAccountIds };
  }
  return jobs.findOneAndUpdate(
    filter,
    {
      $set: {
        status: "running",
        workerId,
        startedAt: now,
        leaseExpiresAt: new Date(now.getTime() + JOB_LEASE_MS),
        updatedAt: now,
      },
      $inc: { attempts: 1 },
    },
    // Prioritize highest-priority and most recently received account events.
    { sort: { priority: -1, updatedAt: -1, createdAt: 1 }, returnDocument: "after" }
  );
}

export async function renewMetaSyncJobLease(job) {
  const now = new Date();
  const client = await clientPromise;
  const result = await client.db(DB_NAME).collection(COLLECTION).updateOne(
    { _id: job._id, status: "running", workerId: job.workerId },
    { $set: { leaseExpiresAt: new Date(now.getTime() + JOB_LEASE_MS), updatedAt: now } }
  );
  return result.modifiedCount === 1;
}

export async function getMetaSyncJobStatus() {
  const client = await clientPromise;
  return client.db(DB_NAME).collection(COLLECTION)
    .find({ status: { $in: ["pending", "running"] } })
    .project({
      _id: 1,
      type: 1,
      source: 1,
      metaAccountId: 1,
      status: 1,
      attempts: 1,
      availableAt: 1,
      startedAt: 1,
      leaseExpiresAt: 1,
      lastError: 1,
    })
    .sort({ priority: -1, createdAt: 1 })
    .limit(10)
    .toArray();
}

export async function completeMetaSyncJob(job) {
  const now = new Date();
  const client = await clientPromise;
  const jobs = client.db(DB_NAME).collection(COLLECTION);
  const result = await jobs.updateOne(
    { _id: job._id, status: "running", workerId: job.workerId, rerunRequested: { $ne: true } },
    {
      $set: {
        status: "completed",
        completedAt: now,
        updatedAt: now,
        expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
      },
      $unset: { workerId: "", leaseExpiresAt: "", rerunRequested: "" },
    }
  );
  if (result.modifiedCount === 1) return "completed";

  const rerun = await jobs.updateOne(
    { _id: job._id, status: "running", workerId: job.workerId, rerunRequested: true },
    {
      $set: {
        status: "pending",
        availableAt: now,
        updatedAt: now,
        attempts: 0,
        ...(Array.isArray(job.rerunChangedFields) && job.rerunChangedFields.length > 0
          ? { changedFields: job.rerunChangedFields }
          : {}),
      },
      $unset: { workerId: "", leaseExpiresAt: "", rerunRequested: "", rerunChangedFields: "", expiresAt: "" },
    }
  );
  return rerun.modifiedCount === 1 ? "pending" : "lost";
}

export async function failMetaSyncJob(job, error, retryAfterMs = 0) {
  const now = new Date();
  const retryable = Boolean(
    error?.retryable ||
    error?.code === "META_BACKOFF" ||
    error?.code === "SYNC_LOCKED" ||
    error?.type === "rate_limit" ||
    error?.type === "network" ||
    error?.httpStatus === 429 ||
    error?.status === 429 ||
    error?.httpStatus >= 500 ||
    error?.status >= 500 ||
    ["AbortError", "TypeError"].includes(error?.name) ||
    /^ECONN|^ETIMEDOUT|^EAI_AGAIN/.test(String(error?.code || ""))
  );
  const shouldRetry = retryable && Number(job.attempts || 0) < MAX_JOB_ATTEMPTS;
  const backoffMs = Math.max(
    1000,
    Math.min(
      Number(retryAfterMs || error?.retryAfterMs || 0) ||
        Math.min(30000 * (2 ** Math.max(0, Number(job.attempts || 1) - 1)), 10 * 60 * 1000),
      30 * 60 * 1000
    )
  );
  const client = await clientPromise;
  const jobs = client.db(DB_NAME).collection(COLLECTION);

  if (shouldRetry) {
    const result = await jobs.updateOne(
      { _id: job._id, status: "running", workerId: job.workerId },
      {
        $set: {
          status: "pending",
          availableAt: new Date(now.getTime() + backoffMs),
          lastError: String(error?.message || "Meta sync failed").slice(0, 500),
          updatedAt: now,
        },
        $unset: { workerId: "", leaseExpiresAt: "", expiresAt: "" },
      }
    );
    return { status: result.modifiedCount === 1 ? "pending" : "lost", retryAfterMs: result.modifiedCount === 1 ? backoffMs : 0 };
  }

  const result = await jobs.updateOne(
    { _id: job._id, status: "running", workerId: job.workerId },
    {
      $set: {
        status: "failed",
        failedAt: now,
        lastError: String(error?.message || "Meta sync failed").slice(0, 500),
        updatedAt: now,
        expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
      },
      $unset: { workerId: "", leaseExpiresAt: "" },
    }
  );
  return { status: result.modifiedCount === 1 ? "failed" : "lost", retryAfterMs: 0 };
}
