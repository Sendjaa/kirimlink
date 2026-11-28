import { env } from '@/lib/env';
import { kvGetJson, kvSetJson } from '@/lib/storage/kv';

export type RateLimitActionKind = 'dm' | 'private_reply' | 'public_reply';

export interface RateLimitCheckResult {
  allowed: boolean;
  reason?: string;
  retryAfterMs?: number;
  accountCountLastHour: number;
  recipientCountLastHour: number;
}

interface RateLimitBucketStore {
  updatedAt: string;
  accountTimestamps: number[];
  publicReplyTimestamps: number[];
  recipients: Record<string, number[]>;
}

const HOUR_MS = 60 * 60 * 1000;
const DEFAULT_ACCOUNT_HOURLY_DM_LIMIT = 150;
const DEFAULT_ACCOUNT_HOURLY_COMMENT_LIMIT = 90;
const DEFAULT_RECIPIENT_HOURLY_DM_LIMIT = 6;
const DEFAULT_RECIPIENT_MIN_GAP_MS = 8_000;

function readPositiveIntEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function getLimitsConfig() {
  return {
    accountHourlyDmLimit: readPositiveIntEnv(
      'ACCOUNT_HOURLY_DM_LIMIT',
      DEFAULT_ACCOUNT_HOURLY_DM_LIMIT
    ),
    accountHourlyCommentLimit: readPositiveIntEnv(
      'ACCOUNT_HOURLY_COMMENT_LIMIT',
      DEFAULT_ACCOUNT_HOURLY_COMMENT_LIMIT
    ),
    recipientHourlyDmLimit: readPositiveIntEnv(
      'RECIPIENT_HOURLY_DM_LIMIT',
      DEFAULT_RECIPIENT_HOURLY_DM_LIMIT
    ),
    recipientMinGapMs: readPositiveIntEnv(
      'RECIPIENT_MIN_GAP_MS',
      DEFAULT_RECIPIENT_MIN_GAP_MS
    ),
  };
}

function sanitizeKey(raw?: string): string {
  const clean = (raw || 'default').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  return clean || 'default';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function getRandomHumanDelayMs(): number {
  if (!env.HUMAN_DELAY_ENABLED) return 0;
  const min = Math.min(env.HUMAN_DELAY_MIN_MS, env.HUMAN_DELAY_MAX_MS);
  const max = Math.max(env.HUMAN_DELAY_MIN_MS, env.HUMAN_DELAY_MAX_MS);
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

// Antrean berurutan per akun agar balasan tidak menumpuk saat postingan viral,
// namun akun yang berbeda tetap dapat berjalan secara paralel.
const accountQueues = new Map<string, Promise<unknown>>();

export function schedulePacedAction<T>(
  task: () => Promise<T>,
  accountId = 'default'
): Promise<T> {
  const queueKey = sanitizeKey(accountId);
  const currentChain = accountQueues.get(queueKey) ?? Promise.resolve();

  const next = currentChain.then(async () => {
    const delayMs = getRandomHumanDelayMs();
    if (delayMs > 0) {
      await sleep(delayMs);
    }
    return task();
  });

  const settledChain = next.catch(() => undefined);
  accountQueues.set(queueKey, settledChain);
  return next;
}

const memoryBuckets = new Map<string, RateLimitBucketStore>();

function pruneBucket(
  raw: RateLimitBucketStore | null | undefined,
  now: number
): RateLimitBucketStore {
  const cutoff = now - HOUR_MS;
  const accountTimestamps = Array.isArray(raw?.accountTimestamps)
    ? raw!.accountTimestamps.filter((ts) => typeof ts === 'number' && ts > cutoff)
    : [];
  const publicReplyTimestamps = Array.isArray(raw?.publicReplyTimestamps)
    ? raw!.publicReplyTimestamps.filter(
        (ts) => typeof ts === 'number' && ts > cutoff
      )
    : [];

  const recipients: Record<string, number[]> = {};
  if (raw?.recipients && typeof raw.recipients === 'object') {
    for (const [recId, list] of Object.entries(raw.recipients)) {
      if (!Array.isArray(list)) continue;
      const valid = list.filter((ts) => typeof ts === 'number' && ts > cutoff);
      if (valid.length > 0) {
        recipients[recId] = valid;
      }
    }
  }

  return {
    updatedAt: new Date(now).toISOString(),
    accountTimestamps,
    publicReplyTimestamps,
    recipients,
  };
}

async function readBucket(
  accountId: string,
  now: number
): Promise<RateLimitBucketStore> {
  const safeAcc = sanitizeKey(accountId);
  const redisKey = `kirimlink:ratelimit:${safeAcc}`;
  const localFile = `ratelimit-${safeAcc}.json`;

  const stored = await kvGetJson<RateLimitBucketStore>(redisKey, localFile);
  const merged = stored ?? memoryBuckets.get(safeAcc) ?? null;
  const pruned = pruneBucket(merged, now);
  memoryBuckets.set(safeAcc, pruned);
  return pruned;
}

async function writeBucket(
  accountId: string,
  bucket: RateLimitBucketStore
): Promise<void> {
  const safeAcc = sanitizeKey(accountId);
  const redisKey = `kirimlink:ratelimit:${safeAcc}`;
  const localFile = `ratelimit-${safeAcc}.json`;
  memoryBuckets.set(safeAcc, bucket);
  await kvSetJson(redisKey, localFile, bucket);
}

/**
 * Memeriksa dan mencatat kuota rate limit per akun dan per penerima.
 * Jika diizinkan, timestamp aksi langsung dicatat ke jendela 1 jam.
 */
export async function consumeAccountRateLimit(params: {
  accountId?: string;
  recipientId?: string;
  kind: RateLimitActionKind;
}): Promise<RateLimitCheckResult> {
  const now = Date.now();
  const limits = getLimitsConfig();
  const safeAcc = sanitizeKey(params.accountId);
  const safeRecipient = params.recipientId?.trim() || '';

  const bucket = await readBucket(safeAcc, now);
  const recipientHistory = safeRecipient
    ? bucket.recipients[safeRecipient] ?? []
    : [];

  if (params.kind === 'public_reply') {
    const count = bucket.publicReplyTimestamps.length;
    if (count >= limits.accountHourlyCommentLimit) {
      const oldest = bucket.publicReplyTimestamps[0] ?? now;
      return {
        allowed: false,
        reason: `Batas balasan komentar publik per akun tercapai (${count}/${limits.accountHourlyCommentLimit} per jam).`,
        retryAfterMs: Math.max(1000, oldest + HOUR_MS - now),
        accountCountLastHour: count,
        recipientCountLastHour: recipientHistory.length,
      };
    }

    bucket.publicReplyTimestamps.push(now);
    bucket.updatedAt = new Date(now).toISOString();
    await writeBucket(safeAcc, bucket);

    return {
      allowed: true,
      accountCountLastHour: bucket.publicReplyTimestamps.length,
      recipientCountLastHour: recipientHistory.length,
    };
  }

  // Untuk 'dm' atau 'private_reply'
  const accountDmCount = bucket.accountTimestamps.length;
  if (accountDmCount >= limits.accountHourlyDmLimit) {
    const oldest = bucket.accountTimestamps[0] ?? now;
    return {
      allowed: false,
      reason: `Batas pengiriman DM akun tercapai (${accountDmCount}/${limits.accountHourlyDmLimit} per jam).`,
      retryAfterMs: Math.max(1000, oldest + HOUR_MS - now),
      accountCountLastHour: accountDmCount,
      recipientCountLastHour: recipientHistory.length,
    };
  }

  if (safeRecipient) {
    const lastSentAt = recipientHistory[recipientHistory.length - 1];
    if (
      typeof lastSentAt === 'number' &&
      now - lastSentAt < limits.recipientMinGapMs
    ) {
      const waitMs = limits.recipientMinGapMs - (now - lastSentAt);
      return {
        allowed: false,
        reason: `Jeda anti-spam penerima aktif (tunggu ${Math.ceil(waitMs / 1000)} detik sebelum mengirim DM lagi ke pengguna ini).`,
        retryAfterMs: waitMs,
        accountCountLastHour: accountDmCount,
        recipientCountLastHour: recipientHistory.length,
      };
    }

    if (recipientHistory.length >= limits.recipientHourlyDmLimit) {
      const oldestRec = recipientHistory[0] ?? now;
      return {
        allowed: false,
        reason: `Batas DM per penerima tercapai (${recipientHistory.length}/${limits.recipientHourlyDmLimit} per jam).`,
        retryAfterMs: Math.max(1000, oldestRec + HOUR_MS - now),
        accountCountLastHour: accountDmCount,
        recipientCountLastHour: recipientHistory.length,
      };
    }
  }

  bucket.accountTimestamps.push(now);
  if (safeRecipient) {
    bucket.recipients[safeRecipient] = [...recipientHistory, now];
  }
  bucket.updatedAt = new Date(now).toISOString();
  await writeBucket(safeAcc, bucket);

  return {
    allowed: true,
    accountCountLastHour: bucket.accountTimestamps.length,
    recipientCountLastHour: safeRecipient
      ? (bucket.recipients[safeRecipient]?.length ?? 0)
      : 0,
  };
}
