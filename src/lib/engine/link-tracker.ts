import { kvGetJson, kvSetJson } from '@/lib/storage/kv';
import type { ConnectedIgAccount } from './accounts-store';

export interface TrackedLinkItem {
  slug: string;
  targetUrl: string;
  ruleId?: string;
  ruleName?: string;
  clicks: number;
  createdAt: string;
  lastClickedAt?: string;
}

export interface LinkClickEvent {
  id: string;
  slug: string;
  targetUrl: string;
  ruleId?: string;
  ruleName?: string;
  clickedAt: string;
  userAgent?: string;
  referer?: string;
}

interface LinkTrackerStore {
  links: Record<string, TrackedLinkItem>;
  recentClicks: LinkClickEvent[];
}

interface AccountsSnapshot {
  activeAccountId?: string;
  accounts?: ConnectedIgAccount[];
}

const BASE_REDIS_KEY = 'kirimlink:links';
const BASE_LOCAL_FILE = 'link-tracker.json';
const ACCOUNTS_REDIS_KEY = 'kirimlink:accounts';
const ACCOUNTS_LOCAL_FILE = 'ig-accounts.json';
const MAX_CLICKS = 500;

function sanitizeAccountSlug(rawId?: string): string {
  if (!rawId) return '';
  return rawId.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
}

function buildTargetForAccount(
  accountId: string | undefined,
  accounts: ConnectedIgAccount[]
): { redisKey: string; localFile: string } {
  const cleanId = (accountId || '').trim();
  if (!cleanId || accounts.length === 0 || accounts[0]?.id === cleanId) {
    return {
      redisKey: BASE_REDIS_KEY,
      localFile: BASE_LOCAL_FILE,
    };
  }
  const safeId = sanitizeAccountSlug(cleanId) || 'default';
  return {
    redisKey: `${BASE_REDIS_KEY}:${safeId}`,
    localFile: `link-tracker-${safeId}.json`,
  };
}

async function resolveLinkStorageTarget(explicitAccountId?: string): Promise<{
  redisKey: string;
  localFile: string;
  allTargets: Array<{ redisKey: string; localFile: string }>;
}> {
  const accStore = await kvGetJson<AccountsSnapshot>(
    ACCOUNTS_REDIS_KEY,
    ACCOUNTS_LOCAL_FILE
  );
  const accounts = Array.isArray(accStore?.accounts) ? accStore.accounts : [];
  const activeId = (explicitAccountId?.trim() || accStore?.activeAccountId || '').trim();

  const primary = buildTargetForAccount(activeId, accounts);
  const candidateIds = [
    undefined,
    ...accounts.map((a) => a.id),
  ];

  const uniqueMap = new Map<string, { redisKey: string; localFile: string }>();
  uniqueMap.set(`${primary.redisKey}|${primary.localFile}`, primary);

  for (const id of candidateIds) {
    const t = buildTargetForAccount(id, accounts);
    const key = `${t.redisKey}|${t.localFile}`;
    if (!uniqueMap.has(key)) {
      uniqueMap.set(key, t);
    }
  }

  return {
    redisKey: primary.redisKey,
    localFile: primary.localFile,
    allTargets: Array.from(uniqueMap.values()),
  };
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function makeSlug(targetUrl: string, ruleId?: string): string {
  const base = `${ruleId ?? 'link'}:${targetUrl}`;
  let hash = 2166136261;
  for (let i = 0; i < base.length; i += 1) {
    hash ^= base.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `l${(hash >>> 0).toString(36)}`;
}

async function readStoreFromTarget(target: {
  redisKey: string;
  localFile: string;
}): Promise<LinkTrackerStore> {
  const stored = await kvGetJson<LinkTrackerStore>(
    target.redisKey,
    target.localFile
  );
  return {
    links: stored?.links ?? {},
    recentClicks: Array.isArray(stored?.recentClicks) ? stored.recentClicks : [],
  };
}

async function writeStoreToTarget(
  target: { redisKey: string; localFile: string },
  data: LinkTrackerStore
): Promise<void> {
  await kvSetJson(target.redisKey, target.localFile, data);
}

async function readStore(accountId?: string): Promise<LinkTrackerStore> {
  const target = await resolveLinkStorageTarget(accountId);
  return readStoreFromTarget(target);
}

async function writeStore(
  data: LinkTrackerStore,
  accountId?: string
): Promise<void> {
  const target = await resolveLinkStorageTarget(accountId);
  await writeStoreToTarget(target, data);
}

export async function registerTrackedLink(params: {
  targetUrl: string;
  ruleId?: string;
  ruleName?: string;
  customSlug?: string;
  accountId?: string;
}): Promise<TrackedLinkItem | null> {
  if (!isSafeHttpUrl(params.targetUrl)) return null;

  const store = await readStore(params.accountId);
  const slug = (params.customSlug?.trim() || makeSlug(params.targetUrl, params.ruleId))
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '');

  if (!slug) return null;

  const existing = store.links[slug];
  if (existing) {
    store.links[slug] = {
      ...existing,
      targetUrl: params.targetUrl,
      ruleId: params.ruleId ?? existing.ruleId,
      ruleName: params.ruleName ?? existing.ruleName,
    };
    await writeStore(store, params.accountId);
    return store.links[slug];
  }

  const created: TrackedLinkItem = {
    slug,
    targetUrl: params.targetUrl,
    ruleId: params.ruleId,
    ruleName: params.ruleName,
    clicks: 0,
    createdAt: new Date().toISOString(),
  };

  store.links[slug] = created;
  await writeStore(store, params.accountId);
  return created;
}

export async function wrapTrackingUrl(params: {
  baseUrl: string;
  targetUrl: string;
  ruleId?: string;
  ruleName?: string;
  accountId?: string;
}): Promise<string> {
  if (!isSafeHttpUrl(params.targetUrl)) return params.targetUrl;

  const item = await registerTrackedLink({
    targetUrl: params.targetUrl,
    ruleId: params.ruleId,
    ruleName: params.ruleName,
    accountId: params.accountId,
  });

  if (!item) return params.targetUrl;
  const cleanBase = params.baseUrl.replace(/\/+$/, '');
  return `${cleanBase}/go/${item.slug}`;
}

export async function recordLinkClick(params: {
  slug: string;
  userAgent?: string;
  referer?: string;
  accountId?: string;
}): Promise<TrackedLinkItem | null> {
  const resolved = await resolveLinkStorageTarget(params.accountId);

  for (const target of resolved.allTargets) {
    const store = await readStoreFromTarget(target);
    const item = store.links[params.slug];
    if (!item || !isSafeHttpUrl(item.targetUrl)) continue;

    const nowIso = new Date().toISOString();
    const updated: TrackedLinkItem = {
      ...item,
      clicks: (item.clicks ?? 0) + 1,
      lastClickedAt: nowIso,
    };

    store.links[params.slug] = updated;
    store.recentClicks = [
      {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        slug: updated.slug,
        targetUrl: updated.targetUrl,
        ruleId: updated.ruleId,
        ruleName: updated.ruleName,
        clickedAt: nowIso,
        userAgent: params.userAgent,
        referer: params.referer,
      },
      ...store.recentClicks,
    ].slice(0, MAX_CLICKS);

    await writeStoreToTarget(target, store);
    return updated;
  }

  return null;
}

export async function listTrackedLinks(
  accountId?: string
): Promise<TrackedLinkItem[]> {
  const store = await readStore(accountId);
  return Object.values(store.links).sort((a, b) => b.clicks - a.clicks);
}

export async function dispatchExternalWebhook(
  webhookUrl: string | undefined,
  payload: Record<string, unknown>,
  timeoutMs = 4000
): Promise<{ ok: boolean; status?: number; error?: string }> {
  const url = webhookUrl?.trim();
  if (!url) return { ok: false, error: 'Webhook URL kosong' };
  if (!isSafeHttpUrl(url)) return { ok: false, error: 'Webhook URL tidak valid' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    return { ok: res.ok, status: res.status };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}
