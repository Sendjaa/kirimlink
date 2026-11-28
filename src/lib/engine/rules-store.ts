import { AUTOMATION_RULES } from '../../../config/automations';
import { kvGetJson, kvSetJson } from '@/lib/storage/kv';
import type { ConnectedIgAccount } from './accounts-store';
import type {
  AutomationRuleItem,
  DmMessageFormat,
  TriggerType,
} from './rule-types';

const BASE_REDIS_KEY = 'kirimlink:rules';
const BASE_LOCAL_FILE = 'automations.json';
const ACCOUNTS_REDIS_KEY = 'kirimlink:accounts';
const ACCOUNTS_LOCAL_FILE = 'ig-accounts.json';

interface AccountsSnapshot {
  activeAccountId?: string;
  accounts?: ConnectedIgAccount[];
}

function sanitizeAccountSlug(rawId?: string): string {
  if (!rawId) return '';
  return rawId.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
}

async function resolveRulesStorageTarget(explicitAccountId?: string): Promise<{
  redisKey: string;
  localFile: string;
  scopeId: string;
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
      scopeId: targetId || 'default',
    };
  }

  const safeId = sanitizeAccountSlug(targetId) || 'default';
  return {
    redisKey: `${BASE_REDIS_KEY}:${safeId}`,
    localFile: `automations-${safeId}.json`,
    scopeId: safeId,
  };
}

function getDefaultSeedRules(): AutomationRuleItem[] {
  return AUTOMATION_RULES.map((rule) => ({
    id: rule.id,
    name: rule.id,
    triggerType: 'comment',
    keywords: [rule.pattern.source],
    matchMode: 'regex',
    mediaId: rule.mediaId,
    dmFormat: 'text',
    dmText: rule.dmText,
    carouselCards: [],
    quickReplies: [],
    publicReplies: rule.publicReplies ?? [],
    enabled: true,
    triggerCount: 0,
  }));
}

export async function getRules(accountId?: string): Promise<AutomationRuleItem[]> {
  const { redisKey, localFile } = await resolveRulesStorageTarget(accountId);
  const stored = await kvGetJson<AutomationRuleItem[]>(redisKey, localFile);

  if (Array.isArray(stored)) {
    return stored.map((r) => ({
      ...r,
      triggerType: r.triggerType ?? 'comment',
      dmFormat:
        r.dmFormat ??
        (r.carouselCards && r.carouselCards.length > 0
          ? 'carousel'
          : r.ctaLabel && r.ctaUrl
            ? 'cta'
            : 'text'),
      carouselCards: Array.isArray(r.carouselCards) ? r.carouselCards : [],
      quickReplies: Array.isArray(r.quickReplies) ? r.quickReplies : [],
    }));
  }

  const initialRules = getDefaultSeedRules();
  try {
    await kvSetJson(redisKey, localFile, initialRules);
  } catch {
    // Abaikan jika filesystem bersifat read-only
  }

  return initialRules;
}

export async function saveRules(
  rules: AutomationRuleItem[],
  accountId?: string
): Promise<AutomationRuleItem[]> {
  const { redisKey, localFile } = await resolveRulesStorageTarget(accountId);

  const sanitized: AutomationRuleItem[] = rules.map((r, index) => {
    const triggerType: TriggerType =
      r.triggerType === 'dm' || r.triggerType === 'story_mention'
        ? r.triggerType
        : 'comment';

    const dmFormat: DmMessageFormat =
      r.dmFormat === 'carousel' || r.dmFormat === 'cta'
        ? r.dmFormat
        : r.ctaLabel && r.ctaUrl
          ? 'cta'
          : 'text';

    const carouselCards = Array.isArray(r.carouselCards)
      ? r.carouselCards
          .map((c, cIdx) => ({
            id: (c.id || `card-${cIdx + 1}`).trim(),
            title: String(c.title ?? '').trim().slice(0, 80),
            subtitle: c.subtitle?.trim().slice(0, 80) || undefined,
            imageUrl: c.imageUrl?.trim() || undefined,
            buttonLabel: c.buttonLabel?.trim().slice(0, 20) || undefined,
            buttonUrl: c.buttonUrl?.trim() || undefined,
          }))
          .filter((c) => Boolean(c.title))
          .slice(0, 10)
      : [];

    const quickReplies = Array.isArray(r.quickReplies)
      ? r.quickReplies
          .map((q, qIdx) => ({
            id: (q.id || `qr-${qIdx + 1}`).trim(),
            title: String(q.title ?? '').trim().slice(0, 20),
            replyText: String(q.replyText ?? '').trim(),
          }))
          .filter((q) => Boolean(q.title && q.replyText))
          .slice(0, 13)
      : [];

    return {
      id: (r.id || `rule-${index + 1}`).trim(),
      name: (r.name || r.id || `Rule ${index + 1}`).trim(),
      triggerType,
      keywords: Array.isArray(r.keywords)
        ? r.keywords.map((k) => String(k).trim()).filter(Boolean)
        : [],
      matchMode:
        r.matchMode === 'exact' || r.matchMode === 'regex'
          ? r.matchMode
          : 'contains',
      mediaId:
        triggerType === 'comment' ? r.mediaId?.trim() || undefined : undefined,
      dmFormat,
      dmText: String(r.dmText ?? '').trim(),
      ctaLabel: dmFormat === 'cta' ? r.ctaLabel?.trim() || undefined : undefined,
      ctaUrl: dmFormat === 'cta' ? r.ctaUrl?.trim() || undefined : undefined,
      carouselCards: dmFormat === 'carousel' ? carouselCards : [],
      quickReplies,
      followGateEnabled: Boolean(r.followGateEnabled),
      followGateText: r.followGateText?.trim() || undefined,
      followGateButtonLabel: r.followGateButtonLabel?.trim() || undefined,
      publicReplies:
        triggerType === 'comment' && Array.isArray(r.publicReplies)
          ? r.publicReplies.map((p) => String(p).trim()).filter(Boolean)
          : [],
      enabled: Boolean(r.enabled),
      triggerCount: typeof r.triggerCount === 'number' ? r.triggerCount : 0,
    };
  });

  await kvSetJson(redisKey, localFile, sanitized);
  return sanitized;
}

export async function incrementRuleTriggerCount(
  ruleId: string,
  accountId?: string
): Promise<void> {
  try {
    const rules = await getRules(accountId);
    const updated = rules.map((r) =>
      r.id === ruleId ? { ...r, triggerCount: (r.triggerCount ?? 0) + 1 } : r
    );
    await saveRules(updated, accountId);
  } catch {
    // Jangan gagalkan webhook jika pembaruan statistik gagal
  }
}
