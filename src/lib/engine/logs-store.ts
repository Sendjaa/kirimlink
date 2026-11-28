import { kvGetJson, kvSetJson } from '@/lib/storage/kv';
import type { ConnectedIgAccount } from './accounts-store';

export type ActivityEventType =
  | 'comment'
  | 'dm'
  | 'story_mention'
  | 'follow_gate'
  | 'ice_breaker'
  | 'quick_reply'
  | 'moderation'
  | 'default_reply';

export interface ActivityLogItem {
  id: string;
  timestamp: string;
  eventType: ActivityEventType;
  username: string;
  eventId: string;
  commentText: string;
  ruleId: string;
  ruleName: string;
  status: 'sent' | 'partial' | 'gate_sent' | 'failed';
  dmSent: boolean;
  replySent: boolean;
  errorDetail?: string;
}

const BASE_REDIS_KEY = 'kirimlink:logs';
const BASE_LOCAL_FILE = 'activity-logs.json';
const ACCOUNTS_REDIS_KEY = 'kirimlink:accounts';
const ACCOUNTS_LOCAL_FILE = 'ig-accounts.json';
const MAX_LOGS = 100;

interface AccountsSnapshot {
  activeAccountId?: string;
  accounts?: ConnectedIgAccount[];
}

function sanitizeAccountSlug(rawId?: string): string {
  if (!rawId) return '';
  return rawId.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
}

async function resolveLogsStorageTarget(explicitAccountId?: string): Promise<{
  redisKey: string;
  localFile: string;
}> {
  const store = await kvGetJson<AccountsSnapshot>(
    ACCOUNTS_REDIS_KEY,
    ACCOUNTS_LOCAL_FILE
  );
  const accounts = Array.isArray(store?.accounts) ? store.accounts : [];
  const targetId = (explicitAccountId?.trim() || store?.activeAccountId || '').trim();

  if (!targetId || accounts.length === 0 || accounts[0]?.id === targetId) {
    return {
      redisKey: BASE_REDIS_KEY,
      localFile: BASE_LOCAL_FILE,
    };
  }

  const safeId = sanitizeAccountSlug(targetId) || 'default';
  return {
    redisKey: `${BASE_REDIS_KEY}:${safeId}`,
    localFile: `activity-logs-${safeId}.json`,
  };
}

export async function getActivityLogs(
  accountId?: string
): Promise<ActivityLogItem[]> {
  const { redisKey, localFile } = await resolveLogsStorageTarget(accountId);
  const stored = await kvGetJson<ActivityLogItem[]>(redisKey, localFile);

  if (Array.isArray(stored)) {
    return stored.map((item) => ({
      ...item,
      eventType: item.eventType ?? 'comment',
    }));
  }
  return [];
}

export async function appendActivityLog(
  entry: Omit<ActivityLogItem, 'id' | 'timestamp'>,
  accountId?: string
): Promise<void> {
  try {
    const { redisKey, localFile } = await resolveLogsStorageTarget(accountId);
    const existing = await getActivityLogs(accountId);
    const newEntry: ActivityLogItem = {
      ...entry,
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
    };

    const nextLogs = [newEntry, ...existing].slice(0, MAX_LOGS);
    await kvSetJson(redisKey, localFile, nextLogs);
  } catch {
    // Abaikan error IO agar proses background tetap aman
  }
}

export async function clearActivityLogs(accountId?: string): Promise<void> {
  const { redisKey, localFile } = await resolveLogsStorageTarget(accountId);
  await kvSetJson(redisKey, localFile, []);
}
