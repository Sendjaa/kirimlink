import { kvGetJson, kvSetJson } from '@/lib/storage/kv';
import { env } from '@/lib/env';

export interface ModerationConfig {
  autoHideEnabled: boolean;
  blockedKeywords: string[];
  defaultReplyEnabled: boolean;
  defaultReplyText: string;
  cooldownHours: number;
}

interface SenderCooldownRecord {
  lastDefaultReplyAt: number;
}

interface ModerationStoreData {
  cooldownsBySender: Record<string, SenderCooldownRecord>;
}

const REDIS_KEY = 'kirimlink:moderation';
const LOCAL_FILE = 'moderation-state.json';

export const DEFAULT_MODERATION_CONFIG: ModerationConfig = {
  autoHideEnabled: true,
  blockedKeywords: [
    'slot',
    'gacor',
    'judi',
    'zeus',
    'maxwin',
    'togel',
    'pinjol',
    'dm admin',
    'cek profil',
    'murah banget di',
  ],
  defaultReplyEnabled: true,
  defaultReplyText:
    'Halo kak! Pesanmu sudah masuk ya. Admin kami akan segera membalas secepatnya.',
  cooldownHours: 24,
};

async function readStore(): Promise<ModerationStoreData> {
  const stored = await kvGetJson<ModerationStoreData>(REDIS_KEY, LOCAL_FILE);
  return {
    cooldownsBySender: stored?.cooldownsBySender ?? {},
  };
}

async function writeStore(data: ModerationStoreData): Promise<void> {
  await kvSetJson(REDIS_KEY, LOCAL_FILE, data);
}

export function findBlockedKeyword(
  text: string,
  blockedKeywords: string[] = DEFAULT_MODERATION_CONFIG.blockedKeywords
): string | null {
  const normalized = text.toLowerCase();
  for (const rawKw of blockedKeywords) {
    const kw = rawKw.trim().toLowerCase();
    if (!kw) continue;
    if (normalized.includes(kw)) {
      return kw;
    }
  }
  return null;
}

export async function hideInstagramComment(params: {
  commentId: string;
  accessToken?: string;
  graphVersion?: string;
}): Promise<{ ok: boolean; status: number; data: unknown }> {
  const token = params.accessToken ?? env.INSTAGRAM_ACCESS_TOKEN ?? '';
  const version = params.graphVersion ?? 'v27.0';
  const baseUrl = token.startsWith('IGAA')
    ? `https://graph.instagram.com/${version}`
    : `https://graph.facebook.com/${version}`;

  const url = `${baseUrl}/${encodeURIComponent(
    params.commentId
  )}?hide=true&access_token=${encodeURIComponent(token)}`;

  const res = await fetch(url, { method: 'POST' });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  return {
    ok: res.ok,
    status: res.status,
    data,
  };
}

export async function canSendDefaultReply(
  senderId: string,
  cooldownHours: number = DEFAULT_MODERATION_CONFIG.cooldownHours,
  nowMs: number = Date.now()
): Promise<{ allowed: boolean; remainingMs: number }> {
  const store = await readStore();
  const record = store.cooldownsBySender[senderId];

  if (!record?.lastDefaultReplyAt) {
    return { allowed: true, remainingMs: 0 };
  }

  const cooldownMs = cooldownHours * 60 * 60 * 1000;
  const elapsed = nowMs - record.lastDefaultReplyAt;

  if (elapsed >= cooldownMs) {
    return { allowed: true, remainingMs: 0 };
  }

  return {
    allowed: false,
    remainingMs: cooldownMs - elapsed,
  };
}

export async function markDefaultReplySent(
  senderId: string,
  nowMs: number = Date.now()
): Promise<void> {
  const store = await readStore();
  store.cooldownsBySender[senderId] = {
    lastDefaultReplyAt: nowMs,
  };
  await writeStore(store);
}
