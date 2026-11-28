'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  formatMessageTemplate,
  matchRuleFromList,
  type AutomationRuleItem,
  type CarouselCardItem,
  type DmMessageFormat,
  type MatchMode,
  type MessagingProfileConfig,
  type QuickReplyItem,
  type TriggerType,
} from '@/lib/engine/rule-types';
import type { ActivityLogItem } from '@/lib/engine/logs-store';
import LeadsPanel from '@/components/LeadsPanel';
import type { InstagramMediaItem, TokenHealthInfo } from '@/lib/meta/client';

export interface SystemStatusProps {
  healthy: boolean;
  graphVersion: string;
  tokenType: string;
  tokenHealth: TokenHealthInfo;
  storageDriver: string;
  humanDelaySummary: string;
  warnings: string[];
  authEnabled: boolean;
  checks: {
    verifyToken: boolean;
    appSecret: boolean;
    accessToken: boolean;
  };
  initialRules: AutomationRuleItem[];
  initialLogs: ActivityLogItem[];
  initialProfile: MessagingProfileConfig;
}

interface RuleDraft {
  id: string;
  name: string;
  triggerType: TriggerType;
  keywordsText: string;
  matchMode: MatchMode;
  mediaId: string;
  dmFormat: DmMessageFormat;
  dmText: string;
  ctaLabel: string;
  ctaUrl: string;
  carouselCards: CarouselCardItem[];
  quickReplies: QuickReplyItem[];
  followGateEnabled: boolean;
  followGateText: string;
  followGateButtonLabel: string;
  publicRepliesText: string;
  enabled: boolean;
  triggerCount: number;
}

const MATCH_MODE_LABELS: Record<MatchMode, string> = {
  contains: 'Mengandung kata',
  exact: 'Sama persis',
  regex: 'Regex',
};

const TRIGGER_LABELS: Record<TriggerType, string> = {
  comment: 'Komentar',
  dm: 'DM Masuk',
  story_mention: 'Story Mention',
  live_comment: 'IG Live',
};

function toSafeText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.map(toSafeText).join('');
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if ('children' in record) return toSafeText(record.children);
    if ('text' in record) return toSafeText(record.text);
    if ('message' in record) return toSafeText(record.message);
  }
  return '';
}

function ruleToDraft(rule: AutomationRuleItem): RuleDraft {
  const inferredFormat: DmMessageFormat =
    rule.dmFormat ??
    ((rule.carouselCards?.length ?? 0) > 0
      ? 'carousel'
      : rule.ctaLabel && rule.ctaUrl
        ? 'cta'
        : 'text');

  return {
    id: rule.id,
    name: rule.name,
    triggerType: rule.triggerType ?? 'comment',
    keywordsText: rule.keywords.join(', '),
    matchMode: rule.matchMode,
    mediaId: rule.mediaId ?? '',
    dmFormat: inferredFormat,
    dmText: rule.dmText,
    ctaLabel: rule.ctaLabel ?? 'Buka Link',
    ctaUrl: rule.ctaUrl ?? 'https://',
    carouselCards:
      (rule.carouselCards?.length ?? 0) > 0
        ? rule.carouselCards!
        : [
            {
              id: 'card-1',
              title: 'Produk Unggulan #1',
              subtitle: 'Klik tombol di bawah untuk lihat detail',
              imageUrl: '',
              buttonLabel: 'Beli Sekarang',
              buttonUrl: 'https://kirimlink.id',
            },
          ],
    quickReplies: rule.quickReplies ?? [],
    followGateEnabled: Boolean(rule.followGateEnabled),
    followGateText:
      rule.followGateText ??
      'Halo @{username}! Pastikan kamu sudah follow akun ini dulu ya sebelum klaim link-nya 👇',
    followGateButtonLabel:
      rule.followGateButtonLabel ?? 'Saya Sudah Follow ✅',
    publicRepliesText: rule.publicReplies.join('\n'),
    enabled: rule.enabled,
    triggerCount: rule.triggerCount ?? 0,
  };
}

function createEmptyDraft(): RuleDraft {
  return {
    id: `rule-${Date.now().toString(36)}`,
    name: '',
    triggerType: 'comment',
    keywordsText: '',
    matchMode: 'contains',
    mediaId: '',
    dmFormat: 'text',
    dmText: 'Halo @{username}! Ini info lengkap yang kamu minta:',
    ctaLabel: 'Lihat Detail',
    ctaUrl: 'https://kirimlink.id',
    carouselCards: [
      {
        id: `card-${Date.now().toString(36)}`,
        title: 'Produk #1',
        subtitle: 'Deskripsi singkat produk',
        imageUrl: '',
        buttonLabel: 'Lihat Produk',
        buttonUrl: 'https://kirimlink.id',
      },
    ],
    quickReplies: [],
    followGateEnabled: false,
    followGateText:
      'Halo @{username}! Pastikan kamu sudah follow akun ini dulu ya sebelum klaim link-nya 👇',
    followGateButtonLabel: 'Saya Sudah Follow ✅',
    publicRepliesText:
      'Sudah dikirim ke DM ya @{username}! Cek Message Requests 🙌\nMeluncur ke DM kakak 🚀',
    enabled: true,
    triggerCount: 0,
  };
}

type SimulatorMode = TriggerType | 'ice_breaker';

export default function DashboardClient({
  healthy,
  graphVersion,
  tokenType,
  tokenHealth,
  storageDriver,
  humanDelaySummary,
  warnings,
  authEnabled,
  checks,
  initialRules,
  initialLogs,
  initialProfile,
}: SystemStatusProps) {
  const router = useRouter();

  // Multi-Account State
  const [accountsList, setAccountsList] = useState<
    { id: string; label: string; igAccountId: string; enabled: boolean }[]
  >([]);
  const [activeAccountId, setActiveAccountId] = useState<string>('');
  const [showAddAccount, setShowAddAccount] = useState(false);
  const [newAccountLabel, setNewAccountLabel] = useState('');
  const [newAccountIgId, setNewAccountIgId] = useState('');
  const [newAccountToken, setNewAccountToken] = useState('');
  const [accountStatus, setAccountStatus] = useState<string>('');

  const [origin, setOrigin] = useState('http://localhost:3000');
  const [copied, setCopied] = useState(false);

  // Navigasi Utama
  const [activeTab, setActiveTab] = useState<
    'rules' | 'profile' | 'logs' | 'leads' | 'settings'
  >('rules');

  // State Rules
  const [rules, setRules] = useState<AutomationRuleItem[]>(initialRules);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [draft, setDraft] = useState<RuleDraft>(createEmptyDraft);
  const [saveState, setSaveState] = useState<{
    status: 'idle' | 'saving' | 'saved' | 'error';
    message?: string;
  }>({ status: 'idle' });

  // State Ice Breakers & Persistent Menu
  const [profile, setProfile] =
    useState<MessagingProfileConfig>(initialProfile);
  const [profileStatus, setProfileStatus] = useState<{
    type: 'idle' | 'saving' | 'ok' | 'warn' | 'error';
    text?: string;
  }>({ type: 'idle' });

  // State Media Picker IG
  const [mediaList, setMediaList] = useState<InstagramMediaItem[]>([]);
  const [mediaLoading, setMediaLoading] = useState(false);
  const [mediaError, setMediaError] = useState('');

  // State Activity Logs
  const [logs, setLogs] = useState<ActivityLogItem[]>(initialLogs);
  const [logsLoading, setLogsLoading] = useState(false);

  // State Simulator Interaktif
  const [simMode, setSimMode] = useState<SimulatorMode>('comment');
  const [sampleComment, setSampleComment] = useState('mau link nya dong');
  const [sampleUsername, setSampleUsername] = useState('budi_santoso');
  const [sampleMediaId, setSampleMediaId] = useState('');
  const [replyIndex, setReplyIndex] = useState(0);
  const [simGateUnlocked, setSimGateUnlocked] = useState(false);
  const [simSelectedQuickReply, setSimSelectedQuickReply] =
    useState<QuickReplyItem | null>(null);
  const [simProfileInteraction, setSimProfileInteraction] = useState<{
    label: string;
    response: string;
  } | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOrigin(window.location.origin);
    }
  }, []);

  useEffect(() => {
    fetch('/api/accounts')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.accounts) setAccountsList(d.accounts);
        if (d?.activeAccountId) setActiveAccountId(d.activeAccountId);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!activeAccountId) return;
    const q = `accountId=${encodeURIComponent(activeAccountId)}`;
    fetch(`/api/rules?${q}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.rules)) {
          setRules(d.rules);
          setEditingId(null);
          setIsCreating(false);
        }
      })
      .catch(() => {});

    fetch(`/api/logs?${q}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.logs)) {
          setLogs(d.logs);
        }
      })
      .catch(() => {});
  }, [activeAccountId]);

  const handleSwitchAccount = async (accountId: string) => {
    setActiveAccountId(accountId);
    setAccountStatus('Mengalihkan akun...');
    try {
      const res = await fetch('/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'switch', accountId }),
      });
      const data = await res.json();
      if (res.ok) {
        setAccountsList(data.accounts ?? []);
        setActiveAccountId(data.activeAccountId ?? accountId);
        setAccountStatus('Akun aktif diperbarui');
        setTimeout(() => setAccountStatus(''), 2500);
      } else {
        setAccountStatus(data.error || 'Gagal mengganti akun');
      }
    } catch {
      setAccountStatus('Gagal terhubung ke server');
    }
  };

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAccountIgId.trim()) return;
    setAccountStatus('Menyimpan akun...');
    try {
      const res = await fetch('/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label: newAccountLabel,
          igAccountId: newAccountIgId,
          accessToken: newAccountToken,
          setActive: true,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setAccountsList(data.accounts ?? []);
        setActiveAccountId(data.activeAccountId ?? '');
        setNewAccountLabel('');
        setNewAccountIgId('');
        setNewAccountToken('');
        setShowAddAccount(false);
        setAccountStatus('Akun tersimpan & aktif');
        setTimeout(() => setAccountStatus(''), 2500);
      } else {
        setAccountStatus(data.error || 'Gagal menyimpan akun');
      }
    } catch {
      setAccountStatus('Gagal terhubung ke server');
    }
  };

  const webhookUrl = `${origin}/api/webhook`;

  const persistRules = async (nextRules: AutomationRuleItem[]) => {
    setSaveState({ status: 'saving' });
    try {
      const response = await fetch('/api/rules', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rules: nextRules,
          accountId: activeAccountId || 'default',
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Gagal menyimpan perubahan.');
      }

      setRules(data.rules);
      setSaveState({ status: 'saved', message: 'Perubahan tersimpan' });
      setTimeout(() => {
        setSaveState((prev) =>
          prev.status === 'saved' ? { status: 'idle' } : prev
        );
      }, 2200);
    } catch (error) {
      setSaveState({
        status: 'error',
        message:
          error instanceof Error ? error.message : 'Gagal menyimpan aturan.',
      });
    }
  };

  const handleSaveProfile = async (syncToMeta: boolean) => {
    setProfileStatus({
      type: 'saving',
      text: syncToMeta
        ? 'Menyimpan & sinkronisasi ke Instagram...'
        : 'Menyimpan...',
    });

    try {
      const res = await fetch('/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile, syncToMeta }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyimpan pengaturan.');
      }

      setProfile(data.profile);
      if (syncToMeta && data.syncWarning) {
        setProfileStatus({
          type: 'warn',
          text: `Tersimpan lokal, namun sinkronisasi Meta gagal: ${data.syncWarning}`,
        });
      } else if (syncToMeta) {
        setProfileStatus({
          type: 'ok',
          text: 'Tersimpan & tersinkron ke Instagram DM',
        });
      } else {
        setProfileStatus({
          type: 'ok',
          text: 'Pengaturan Ice Breakers & Menu tersimpan',
        });
      }
    } catch (err) {
      setProfileStatus({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan.',
      });
    }
  };

  const handleLoadInstagramMedia = async () => {
    setMediaLoading(true);
    setMediaError('');
    try {
      const res = await fetch('/api/media');
      const data = await res.json();
      if (!res.ok) {
        setMediaError(data.error || 'Gagal memuat postingan IG.');
      } else {
        setMediaList(data.items ?? []);
        if ((data.items ?? []).length === 0) {
          setMediaError('Tidak ada postingan ditemukan.');
        }
      }
    } catch {
      setMediaError('Gagal terhubung ke endpoint /api/media.');
    } finally {
      setMediaLoading(false);
    }
  };

  const handleRefreshLogs = async () => {
    setLogsLoading(true);
    try {
      const q = activeAccountId
        ? `?accountId=${encodeURIComponent(activeAccountId)}`
        : '';
      const res = await fetch(`/api/logs${q}`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.logs)) {
        setLogs(data.logs);
      }
    } finally {
      setLogsLoading(false);
    }
  };

  const handleClearLogs = async () => {
    setLogsLoading(true);
    try {
      const res = await fetch('/api/logs', { method: 'DELETE' });
      if (res.ok) {
        setLogs([]);
      }
    } finally {
      setLogsLoading(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/auth', { method: 'DELETE' });
    router.refresh();
  };

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Abaikan jika diblokir browser
    }
  };

  const handleOpenCreate = () => {
    setActiveTab('rules');
    setEditingId(null);
    setDraft(createEmptyDraft());
    setIsCreating(true);
  };

  const handleOpenEdit = (rule: AutomationRuleItem) => {
    setIsCreating(false);
    setEditingId(rule.id);
    setDraft(ruleToDraft(rule));
  };

  const handleCancelForm = () => {
    setIsCreating(false);
    setEditingId(null);
  };

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();

    const keywords =
      draft.matchMode === 'regex'
        ? [draft.keywordsText.trim()].filter(Boolean)
        : draft.keywordsText
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean);

    if (draft.triggerType !== 'story_mention' && keywords.length === 0) {
      setSaveState({
        status: 'error',
        message: 'Kata kunci pemicu wajib diisi untuk Komentar dan DM Masuk.',
      });
      return;
    }

    if (draft.dmFormat !== 'carousel' && !draft.dmText.trim()) {
      setSaveState({
        status: 'error',
        message: 'Format pesan DM utama wajib diisi.',
      });
      return;
    }

    if (
      draft.dmFormat === 'cta' &&
      (!draft.ctaLabel.trim() || !draft.ctaUrl.trim())
    ) {
      setSaveState({
        status: 'error',
        message: 'Label tombol dan URL CTA wajib diisi.',
      });
      return;
    }

    const validCards = draft.carouselCards.filter((c) => Boolean(c.title.trim()));
    if (draft.dmFormat === 'carousel' && validCards.length === 0) {
      setSaveState({
        status: 'error',
        message: 'Minimal 1 kartu carousel wajib memiliki judul.',
      });
      return;
    }

    const formattedRule: AutomationRuleItem = {
      id: draft.id,
      name: draft.name.trim() || draft.id,
      triggerType: draft.triggerType,
      keywords,
      matchMode: draft.matchMode,
      mediaId:
        draft.triggerType === 'comment'
          ? draft.mediaId.trim() || undefined
          : undefined,
      dmFormat: draft.dmFormat,
      dmText:
        draft.dmText.trim() || validCards[0]?.title || 'Halo @{username}!',
      ctaLabel: draft.dmFormat === 'cta' ? draft.ctaLabel.trim() : undefined,
      ctaUrl: draft.dmFormat === 'cta' ? draft.ctaUrl.trim() : undefined,
      carouselCards: draft.dmFormat === 'carousel' ? validCards : [],
      quickReplies: draft.quickReplies.filter((q) =>
        Boolean(q.title.trim() && q.replyText.trim())
      ),
      followGateEnabled: draft.followGateEnabled,
      followGateText: draft.followGateEnabled
        ? draft.followGateText.trim()
        : undefined,
      followGateButtonLabel: draft.followGateEnabled
        ? draft.followGateButtonLabel.trim()
        : undefined,
      publicReplies:
        draft.triggerType === 'comment'
          ? draft.publicRepliesText
              .split('\n')
              .map((line) => line.trim())
              .filter(Boolean)
          : [],
      enabled: draft.enabled,
      triggerCount: draft.triggerCount,
    };

    const nextRules = isCreating
      ? [formattedRule, ...rules]
      : rules.map((r) => (r.id === formattedRule.id ? formattedRule : r));

    setIsCreating(false);
    setEditingId(null);
    await persistRules(nextRules);
  };

  const handleToggleRule = async (ruleId: string) => {
    const nextRules = rules.map((r) =>
      r.id === ruleId ? { ...r, enabled: !r.enabled } : r
    );
    await persistRules(nextRules);
  };

  const handleDeleteRule = async (ruleId: string) => {
    const nextRules = rules.filter((r) => r.id !== ruleId);
    if (editingId === ruleId) setEditingId(null);
    await persistRules(nextRules);
  };

  const handleTestRule = (rule: AutomationRuleItem) => {
    const trigger: TriggerType = rule.triggerType ?? 'comment';
    const firstKeyword = rule.keywords[0] ?? '';
    const sample =
      rule.matchMode === 'regex'
        ? firstKeyword
            .replace(/\\[bBdDsSwW]/g, '')
            .replace(/[()[\]^$+*?.\\]/g, '')
            .split('|')[0]
            ?.trim() || 'link'
        : firstKeyword ||
          (trigger === 'story_mention' ? 'mention story' : 'link');

    setSimMode(trigger);
    setSampleComment(sample);
    setSampleMediaId(rule.mediaId ?? '');
    setReplyIndex(0);
    setSimGateUnlocked(false);
    setSimSelectedQuickReply(null);
  };

  const insertPlaceholder = (token: string) => {
    setDraft((prev) => ({
      ...prev,
      dmText: prev.dmText
        ? `${prev.dmText}${prev.dmText.endsWith(' ') ? '' : ' '}${token}`
        : token,
    }));
  };

  const simulationResult = useMemo(() => {
    if (simMode === 'ice_breaker') return null;

    const trimmed = sampleComment.trim();
    if (!trimmed && simMode !== 'story_mention') return null;

    const matchedRule = matchRuleFromList(rules, {
      triggerType: simMode,
      text: trimmed,
      mediaId: sampleMediaId,
    });

    if (!matchedRule) {
      return { matched: false as const };
    }

    const formattedDm = formatMessageTemplate(matchedRule.dmText, {
      username: sampleUsername,
      comment: trimmed,
    });

    const formattedGateText = formatMessageTemplate(
      matchedRule.followGateText ||
        'Halo @{username}! Pastikan kamu sudah follow akun ini dulu ya sebelum klaim link-nya 👇',
      {
        username: sampleUsername,
        comment: trimmed,
      }
    );

    const formattedCards = (matchedRule.carouselCards ?? []).map((c) => ({
      ...c,
      title: formatMessageTemplate(c.title, {
        username: sampleUsername,
        comment: trimmed,
      }),
      subtitle: c.subtitle
        ? formatMessageTemplate(c.subtitle, {
            username: sampleUsername,
            comment: trimmed,
          })
        : undefined,
    }));

    const rawPublicReply =
      matchedRule.publicReplies.length > 0
        ? matchedRule.publicReplies[replyIndex % matchedRule.publicReplies.length]
        : null;

    const formattedPublicReply = rawPublicReply
      ? formatMessageTemplate(rawPublicReply, {
          username: sampleUsername,
          comment: trimmed,
        })
      : null;

    return {
      matched: true as const,
      rule: matchedRule,
      formattedDm,
      formattedGateText,
      formattedCards,
      formattedPublicReply,
    };
  }, [
    simMode,
    sampleComment,
    sampleUsername,
    sampleMediaId,
    rules,
    replyIndex,
  ]);

  const activeCount = rules.filter((r) => r.enabled).length;
  const totalTriggers = rules.reduce(
    (acc, r) => acc + (r.triggerCount ?? 0),
    0
  );

  const selectedAccount = accountsList.find((a) => a.id === activeAccountId);

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#111827] antialiased">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-gray-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          {/* Left: Brand & Account Switcher */}
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-tr from-amber-500 via-pink-500 to-purple-600 p-0.5 shadow-sm">
              <div className="flex h-full w-full items-center justify-center rounded-[10px] bg-white text-gray-900">
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <line x1="22" y1="2" x2="11" y2="13" />
                  <polygon points="22 2 15 22 11 13 2 9 22 2" />
                </svg>
              </div>
            </div>

            <span className="shrink-0 text-base font-bold tracking-tight text-gray-900">
              KirimLink
            </span>

            <span className="hidden h-4 w-px bg-gray-200 sm:inline-block" />

            <div className="flex min-w-0 items-center gap-2">
              <select
                aria-label="Pilih Akun Instagram"
                value={activeAccountId}
                onChange={(e) => handleSwitchAccount(e.target.value)}
                className="h-9 max-w-[180px] cursor-pointer truncate rounded-lg border border-gray-200 bg-gray-50 px-3 text-xs font-medium text-gray-800 transition hover:bg-gray-100 focus:border-blue-500 focus:bg-white focus:outline-none sm:max-w-[230px]"
              >
                <option value="">
                  {tokenHealth.username
                    ? `@${tokenHealth.username} (Default)`
                    : 'Default (.env.local)'}
                </option>
                {accountsList.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.label} ({acc.igAccountId})
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setShowAddAccount((v) => !v)}
                className="inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-lg border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 transition hover:bg-gray-50"
              >
                {showAddAccount ? 'Tutup' : '+ Akun'}
              </button>

              {accountStatus && (
                <span className="hidden truncate text-xs font-medium text-emerald-600 lg:inline">
                  {accountStatus}
                </span>
              )}
            </div>
          </div>

          {/* Right: Webhook Status & Logout */}
          <div className="flex shrink-0 items-center gap-2.5">
            <span className="hidden rounded-md bg-gray-100 px-2 py-1 font-mono text-[11px] font-medium text-gray-500 md:inline-block">
              {graphVersion}
            </span>

            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full border border-gray-200 bg-white px-3.5 text-xs font-semibold text-gray-700 shadow-2xs transition hover:bg-gray-50"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  healthy ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              <span>{healthy ? 'Webhook Aktif' : 'Perlu Setup'}</span>
            </button>

            {authEnabled && (
              <button
                type="button"
                onClick={handleLogout}
                title="Keluar"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-500 transition hover:bg-gray-50 hover:text-gray-900"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
              </button>
            )}
          </div>
        </div>

        {/* Add Account Drawer */}
        {showAddAccount && (
          <div className="border-t border-gray-200 bg-gray-50/90 px-4 py-4 sm:px-6">
            <form
              onSubmit={handleAddAccount}
              className="mx-auto grid max-w-6xl gap-3 sm:grid-cols-12 sm:items-end"
            >
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-gray-600">
                  Label Akun
                </label>
                <input
                  type="text"
                  placeholder="Misal: Toko Utama"
                  value={newAccountLabel}
                  onChange={(e) => setNewAccountLabel(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-gray-300 bg-white px-3 text-xs text-gray-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-gray-600">
                  IG Account ID *
                </label>
                <input
                  type="text"
                  required
                  placeholder="178414..."
                  value={newAccountIgId}
                  onChange={(e) => setNewAccountIgId(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-gray-300 bg-white px-3 font-mono text-xs text-gray-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-semibold text-gray-600">
                  Access Token (Opsional)
                </label>
                <input
                  type="password"
                  placeholder="Kosongkan untuk pakai token default"
                  value={newAccountToken}
                  onChange={(e) => setNewAccountToken(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-gray-300 bg-white px-3 text-xs text-gray-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-end gap-2 sm:col-span-2">
                <button
                  type="button"
                  onClick={() => setShowAddAccount(false)}
                  className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="h-9 rounded-lg bg-[#0095F6] px-4 text-xs font-semibold text-white hover:bg-[#1877F2]"
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        {/* Alert Banners */}
        {(warnings.length > 0 ||
          tokenHealth.status === 'expired' ||
          tokenHealth.status === 'expiring_soon' ||
          !authEnabled ||
          saveState.status === 'error') && (
          <div className="space-y-2.5">
            {warnings.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                <p className="font-semibold">
                  Konfigurasi .env.local belum lengkap
                </p>
                <ul className="mt-1 list-inside list-disc space-y-0.5 text-amber-800">
                  {warnings.map((warning, idx) => (
                    <li key={`${toSafeText(warning)}-${idx}`}>
                      {toSafeText(warning)}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {(tokenHealth.status === 'expired' ||
              tokenHealth.status === 'expiring_soon') && (
              <div
                className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-medium ${
                  tokenHealth.status === 'expired'
                    ? 'border-red-200 bg-red-50 text-red-700'
                    : 'border-amber-200 bg-amber-50 text-amber-900'
                }`}
              >
                <span className="h-2 w-2 shrink-0 rounded-full bg-current" />
                <span>
                  {tokenHealth.status === 'expired'
                    ? 'INSTAGRAM_ACCESS_TOKEN sudah kedaluwarsa. Perbarui Long-Lived Token di Meta Developer Dashboard agar auto-DM kembali berjalan.'
                    : `INSTAGRAM_ACCESS_TOKEN akan kedaluwarsa dalam ${tokenHealth.daysRemaining} hari. Segera lakukan refresh token sebelum masa aktif habis.`}
                </span>
              </div>
            )}

            {!authEnabled && (
              <div className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-xs text-gray-600">
                Mode lokal aktif. Set{' '}
                <code className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-[11px] text-gray-900">
                  ADMIN_PASSWORD
                </code>{' '}
                sebelum deploy publik.
              </div>
            )}

            {saveState.status === 'error' && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
                {toSafeText(saveState.message)}
              </div>
            )}
          </div>
        )}

        {/* Profile Summary Card */}
        <section className="rounded-2xl border border-gray-200/90 bg-white p-5 shadow-2xs sm:p-6">
          <div className="flex flex-col justify-between gap-5 md:flex-row md:items-center">
            {/* Identity & Metrics */}
            <div className="flex items-center gap-4">
              <div className="shrink-0 rounded-full bg-gradient-to-tr from-amber-500 via-pink-500 to-purple-600 p-0.5">
                <div className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-white bg-gray-50 text-gray-900">
                  <svg
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  >
                    <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                    <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
                  </svg>
                </div>
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h1 className="truncate text-lg font-bold text-gray-900">
                    {selectedAccount
                      ? `${selectedAccount.label}`
                      : tokenHealth.username
                        ? `@${tokenHealth.username}`
                        : 'Auto-DM & Comment Automation'}
                  </h1>
                  {healthy && (
                    <svg
                      width="17"
                      height="17"
                      viewBox="0 0 24 24"
                      fill="#0095F6"
                      className="shrink-0"
                      aria-label="Terverifikasi"
                    >
                      <path d="M12 2L14.8 4.4L18.5 4.2L19.6 7.7L22.6 9.9L21.5 13.4L22.6 16.9L19.6 19.1L18.5 22.6L14.8 22.4L12 24.8L9.2 22.4L5.5 22.6L4.4 19.1L1.4 16.9L2.5 13.4L1.4 9.9L4.4 7.7L5.5 4.2L9.2 4.4L12 2ZM10.4 16.4L17.1 9.7L15.7 8.3L10.4 13.6L8.3 11.5L6.9 12.9L10.4 16.4Z" />
                    </svg>
                  )}
                </div>

                <p className="mt-0.5 text-xs text-gray-500">
                  {selectedAccount
                    ? `ID: ${selectedAccount.igAccountId} · `
                    : ''}
                  Otomatisasi Komentar, DM, IG Live, Carousel &amp; Leads
                </p>

                <div className="mt-2.5 flex flex-wrap items-center gap-4 text-xs">
                  <span className="text-gray-600">
                    <strong className="font-bold text-gray-900">
                      {activeCount}
                    </strong>{' '}
                    rule aktif
                  </span>
                  <span className="text-gray-300">•</span>
                  <span className="text-gray-600">
                    <strong className="font-bold text-gray-900">
                      {totalTriggers}
                    </strong>{' '}
                    DM terkirim
                  </span>
                  <span className="text-gray-300">•</span>
                  <span className="text-gray-600">
                    <strong className="font-bold text-gray-900">
                      {logs.length}
                    </strong>{' '}
                    aktivitas
                  </span>
                </div>
              </div>
            </div>

            {/* Action Toolbar */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-0.5">
                <a
                  href="/api/export?type=logs"
                  className="whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium text-gray-700 transition hover:bg-white hover:text-gray-900 hover:shadow-2xs"
                >
                  CSV Log
                </a>
                <a
                  href="/api/export?type=links"
                  className="whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium text-gray-700 transition hover:bg-white hover:text-gray-900 hover:shadow-2xs"
                >
                  CSV Link
                </a>
                <a
                  href="/api/export?type=leads"
                  className="whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium text-gray-700 transition hover:bg-white hover:text-gray-900 hover:shadow-2xs"
                >
                  CSV Leads
                </a>
              </div>

              <button
                type="button"
                onClick={handleOpenCreate}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0095F6] px-4 text-xs font-semibold text-white shadow-2xs transition hover:bg-[#1877F2]"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                >
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                <span>Buat Automasi</span>
              </button>
            </div>
          </div>
        </section>

        {/* Navigation Tabs Bar */}
        <div className="border-b border-gray-200">
          <div className="flex items-center justify-between gap-4 overflow-x-auto">
            <nav className="flex min-w-max items-center gap-6">
              {(
                [
                  { id: 'rules', label: `Aturan (${rules.length})` },
                  { id: 'profile', label: 'Ice Breaker & Menu' },
                  { id: 'logs', label: `Log (${logs.length})` },
                  { id: 'leads', label: 'Leads' },
                  { id: 'settings', label: 'Webhook & API' },
                ] as const
              ).map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.id);
                      if (tab.id === 'logs') handleRefreshLogs();
                    }}
                    className={`-mb-px whitespace-nowrap border-b-2 py-3 text-xs font-semibold transition ${
                      isActive
                        ? 'border-gray-900 text-gray-900'
                        : 'border-transparent text-gray-500 hover:text-gray-800'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </nav>

            <div className="shrink-0 text-xs">
              {saveState.status === 'saving' && (
                <span className="text-gray-500">Menyimpan...</span>
              )}
              {saveState.status === 'saved' && (
                <span className="font-semibold text-emerald-600">
                  ✓ Tersimpan
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Main 2-Column Workspace */}
        <section className="grid items-start gap-6 lg:grid-cols-12">
          {/* Left Column: Content Panels (7 Cols) */}
          <div className="space-y-4 lg:col-span-7">
            {/* TAB 1: RULES */}
            {activeTab === 'rules' && (
              <>
                {isCreating && (
                  <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-2xs sm:p-6">
                    <RuleEditorForm
                      title="Automasi Baru"
                      draft={draft}
                      onChange={setDraft}
                      onInsertPlaceholder={insertPlaceholder}
                      onSubmit={handleSaveDraft}
                      onCancel={handleCancelForm}
                      mediaList={mediaList}
                      mediaLoading={mediaLoading}
                      mediaError={mediaError}
                      onLoadMedia={handleLoadInstagramMedia}
                    />
                  </div>
                )}

                {rules.length === 0 && !isCreating ? (
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-gray-200 bg-white px-6 py-16 text-center shadow-2xs">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gray-100 text-gray-700">
                      <svg
                        width="22"
                        height="22"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                      >
                        <line x1="22" y1="2" x2="11" y2="13" />
                        <polygon points="22 2 15 22 11 13 2 9 22 2" />
                      </svg>
                    </div>
                    <h3 className="mt-4 text-sm font-bold text-gray-900">
                      Belum Ada Automasi DM
                    </h3>
                    <p className="mt-1 max-w-xs text-xs leading-relaxed text-gray-500">
                      Buat aturan untuk membalas komentar, DM masuk, Story
                      Mention, atau komentar IG Live secara otomatis.
                    </p>
                    <button
                      type="button"
                      onClick={handleOpenCreate}
                      className="mt-5 h-9 rounded-lg bg-[#0095F6] px-4 text-xs font-semibold text-white hover:bg-[#1877F2]"
                    >
                      Buat Rule Pertama
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {rules.map((rule) =>
                      editingId === rule.id ? (
                        <div
                          key={rule.id}
                          className="rounded-2xl border border-gray-200 bg-white p-5 shadow-2xs sm:p-6"
                        >
                          <RuleEditorForm
                            title={`Edit: ${rule.name}`}
                            draft={draft}
                            onChange={setDraft}
                            onInsertPlaceholder={insertPlaceholder}
                            onSubmit={handleSaveDraft}
                            onCancel={handleCancelForm}
                            mediaList={mediaList}
                            mediaLoading={mediaLoading}
                            mediaError={mediaError}
                            onLoadMedia={handleLoadInstagramMedia}
                          />
                        </div>
                      ) : (
                        <article
                          key={rule.id}
                          className={`overflow-hidden rounded-2xl border border-gray-200/90 bg-white shadow-2xs transition ${
                            !rule.enabled ? 'opacity-60' : ''
                          }`}
                        >
                          {/* Card Header */}
                          <div className="flex items-start justify-between gap-4 border-b border-gray-100 px-5 py-4">
                            <div className="flex min-w-0 items-start gap-3">
                              <div
                                className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                                  rule.enabled
                                    ? 'bg-gradient-to-tr from-amber-500 via-pink-500 to-purple-600 p-0.5'
                                    : 'bg-gray-200 p-0.5'
                                }`}
                              >
                                <div className="flex h-full w-full items-center justify-center rounded-full bg-white text-xs font-bold text-gray-800">
                                  {rule.name.slice(0, 2).toUpperCase()}
                                </div>
                              </div>

                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="truncate text-sm font-bold text-gray-900">
                                    {rule.name}
                                  </h3>
                                  <span className="rounded-md bg-gray-900 px-2 py-0.5 text-[10px] font-semibold text-white">
                                    {
                                      TRIGGER_LABELS[
                                        rule.triggerType ?? 'comment'
                                      ]
                                    }
                                  </span>
                                  <span className="rounded-md bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-600">
                                    {MATCH_MODE_LABELS[rule.matchMode]}
                                  </span>
                                  {rule.dmFormat === 'carousel' && (
                                    <span className="rounded-md bg-purple-50 px-2 py-0.5 text-[10px] font-semibold text-purple-700">
                                      Carousel ({rule.carouselCards?.length ?? 0})
                                    </span>
                                  )}
                                  {(rule.quickReplies?.length ?? 0) > 0 && (
                                    <span className="rounded-md bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
                                      {rule.quickReplies?.length} Quick Reply
                                    </span>
                                  )}
                                  {rule.followGateEnabled && (
                                    <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                      Follow Gate
                                    </span>
                                  )}
                                </div>
                                <p className="mt-1 text-[11px] text-gray-500">
                                  {rule.triggerType === 'comment' ||
                                  !rule.triggerType
                                    ? rule.mediaId
                                      ? `Post ID: ${rule.mediaId}`
                                      : 'Semua Postingan & Reels'
                                    : TRIGGER_LABELS[rule.triggerType]}{' '}
                                  · {rule.triggerCount ?? 0}x terkirim
                                </p>
                              </div>
                            </div>

                            {/* Toggle Switch */}
                            <button
                              type="button"
                              role="switch"
                              aria-checked={rule.enabled}
                              onClick={() => handleToggleRule(rule.id)}
                              title={
                                rule.enabled
                                  ? 'Nonaktifkan rule'
                                  : 'Aktifkan rule'
                              }
                              className={`relative mt-1 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 ${
                                rule.enabled ? 'bg-[#0095F6]' : 'bg-gray-300'
                              }`}
                            >
                              <span
                                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition duration-200 ${
                                  rule.enabled
                                    ? 'translate-x-6'
                                    : 'translate-x-1'
                                }`}
                              />
                            </button>
                          </div>

                          {/* Card Body */}
                          <div className="space-y-3.5 p-5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[11px] font-semibold text-gray-500">
                                Pemicu:
                              </span>
                              {rule.keywords.length > 0 ? (
                                rule.keywords.map((kw) => (
                                  <span
                                    key={kw}
                                    className="rounded-md bg-gray-100 px-2 py-0.5 font-mono text-[11px] font-medium text-gray-800"
                                  >
                                    {kw}
                                  </span>
                                ))
                              ) : (
                                <span className="rounded-md bg-gray-100 px-2 py-0.5 text-[11px] italic text-gray-500">
                                  Semua Story Mention
                                </span>
                              )}
                            </div>

                            {rule.followGateEnabled && (
                              <div className="rounded-xl bg-amber-50/80 p-3.5 text-xs text-gray-800">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
                                  Langkah 1 · Cek Follow
                                </span>
                                <p className="mt-1 whitespace-pre-line leading-relaxed">
                                  {rule.followGateText}
                                </p>
                                <div className="mt-2.5 rounded-lg bg-white px-3 py-1.5 text-center text-[11px] font-semibold text-amber-900 shadow-2xs">
                                  {rule.followGateButtonLabel ||
                                    'Saya Sudah Follow ✅'}
                                </div>
                              </div>
                            )}

                            {/* Carousel or DM Message Preview */}
                            {rule.dmFormat === 'carousel' &&
                            (rule.carouselCards?.length ?? 0) > 0 ? (
                              <div className="flex gap-3 overflow-x-auto pb-1">
                                {rule.carouselCards!.map((card) => (
                                  <div
                                    key={card.id}
                                    className="w-48 shrink-0 overflow-hidden rounded-xl border border-gray-200 bg-gray-50 text-xs"
                                  >
                                    <div className="p-3">
                                      <p className="truncate font-bold text-gray-900">
                                        {card.title}
                                      </p>
                                      {card.subtitle && (
                                        <p className="mt-0.5 line-clamp-2 text-[11px] text-gray-500">
                                          {card.subtitle}
                                        </p>
                                      )}
                                    </div>
                                    {card.buttonLabel && (
                                      <div className="border-t border-gray-200 bg-white py-2 text-center text-[11px] font-semibold text-[#0095F6]">
                                        {card.buttonLabel}
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="rounded-xl bg-gray-50 p-3.5 text-xs leading-relaxed whitespace-pre-line text-gray-800">
                                {rule.followGateEnabled && (
                                  <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-gray-500">
                                    Langkah 2 · Link Utama
                                  </span>
                                )}
                                {rule.dmText}
                                {rule.ctaLabel && rule.ctaUrl && (
                                  <div className="mt-3 overflow-hidden rounded-lg border border-gray-200 bg-white">
                                    <div className="px-3 py-2 text-center text-[11px] font-semibold text-[#0095F6]">
                                      {rule.ctaLabel}
                                    </div>
                                    <div className="truncate border-t border-gray-100 bg-gray-50 px-3 py-1 text-center font-mono text-[10px] text-gray-500">
                                      {rule.ctaUrl}
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Quick Replies */}
                            {(rule.quickReplies?.length ?? 0) > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[11px] font-semibold text-gray-500">
                                  Quick Replies:
                                </span>
                                {rule.quickReplies!.map((qr) => (
                                  <span
                                    key={qr.id}
                                    className="rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-medium text-[#0095F6]"
                                  >
                                    {qr.title}
                                  </span>
                                ))}
                              </div>
                            )}

                            {/* Public Replies */}
                            {rule.publicReplies.length > 0 && (
                              <div className="rounded-xl bg-gray-50 px-3.5 py-2.5">
                                <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                                  Balasan Komentar ({rule.publicReplies.length}{' '}
                                  variasi)
                                </p>
                                <ul className="mt-1.5 space-y-1">
                                  {rule.publicReplies.map((reply) => (
                                    <li
                                      key={reply}
                                      className="text-xs text-gray-700 before:mr-1.5 before:text-gray-400 before:content-['↳']"
                                    >
                                      {reply}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>

                          {/* Card Footer */}
                          <div className="flex items-center justify-between border-t border-gray-100 bg-gray-50/50 px-5 py-2.5 text-xs">
                            <div className="flex items-center gap-4">
                              <button
                                type="button"
                                onClick={() => handleTestRule(rule)}
                                className="inline-flex items-center gap-1.5 font-semibold text-[#0095F6] transition hover:text-[#1877F2]"
                              >
                                <svg
                                  width="12"
                                  height="12"
                                  viewBox="0 0 24 24"
                                  fill="currentColor"
                                >
                                  <polygon points="5 3 19 12 5 21 5 3" />
                                </svg>
                                <span>Simulasikan</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleOpenEdit(rule)}
                                className="font-semibold text-gray-700 transition hover:text-gray-900"
                              >
                                Edit
                              </button>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleDeleteRule(rule.id)}
                              className="font-semibold text-red-500 transition hover:text-red-700"
                            >
                              Hapus
                            </button>
                          </div>
                        </article>
                      )
                    )}
                  </div>
                )}
              </>
            )}

            {/* TAB 2: ICE BREAKERS & PERSISTENT MENU */}
            {activeTab === 'profile' && (
              <div className="space-y-6 rounded-2xl border border-[#DBDBDB] bg-white p-5 text-xs sm:p-6">
                {profileStatus.type !== 'idle' && (
                  <div
                    className={`rounded-xl border px-4 py-3 font-medium ${
                      profileStatus.type === 'ok'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : profileStatus.type === 'warn'
                          ? 'border-amber-200 bg-amber-50 text-amber-800'
                          : profileStatus.type === 'error'
                            ? 'border-[#ED4956]/30 bg-[#ED4956]/10 text-[#ED4956]'
                            : 'border-[#DBDBDB] bg-[#FAFAFA] text-[#737373]'
                    }`}
                  >
                    {profileStatus.text}
                  </div>
                )}

                <div>
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h3 className="text-sm font-bold text-[#262626]">
                        Ice Breakers (Pertanyaan Pembuka DM)
                      </h3>
                      <p className="mt-0.5 text-[#737373]">
                        Muncul otomatis saat pengguna membuka DM pertama kali
                        (maks. 4)
                      </p>
                    </div>
                    {profile.iceBreakers.length < 4 && (
                      <button
                        type="button"
                        onClick={() =>
                          setProfile((p) => ({
                            ...p,
                            iceBreakers: [
                              ...p.iceBreakers,
                              {
                                id: `ib-${Date.now().toString(36)}`,
                                question: '',
                                replyText:
                                  'Halo @{username}! Terima kasih sudah bertanya.',
                              },
                            ],
                          }))
                        }
                        className="h-8 shrink-0 rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] px-3 font-semibold text-[#262626] transition hover:bg-[#EFEFEF]"
                      >
                        + Pertanyaan
                      </button>
                    )}
                  </div>

                  <div className="mt-4 space-y-3">
                    {profile.iceBreakers.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-[#DBDBDB] p-6 text-center text-[#737373]">
                        Belum ada Ice Breaker. Klik + Pertanyaan untuk
                        menambahkan.
                      </p>
                    ) : (
                      profile.iceBreakers.map((ib, idx) => (
                        <div
                          key={ib.id}
                          className="space-y-2.5 rounded-xl border border-[#DBDBDB] bg-[#FAFAFA] p-4"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[11px] font-semibold text-[#737373]">
                              Pertanyaan #{idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setProfile((p) => ({
                                  ...p,
                                  iceBreakers: p.iceBreakers.filter(
                                    (item) => item.id !== ib.id
                                  ),
                                }))
                              }
                              className="text-[11px] font-semibold text-[#ED4956] hover:opacity-75"
                            >
                              Hapus
                            </button>
                          </div>
                          <input
                            type="text"
                            maxLength={80}
                            value={ib.question}
                            onChange={(e) =>
                              setProfile((p) => ({
                                ...p,
                                iceBreakers: p.iceBreakers.map((item) =>
                                  item.id === ib.id
                                    ? { ...item, question: e.target.value }
                                    : item
                                ),
                              }))
                            }
                            placeholder="Teks pertanyaan (maks 80 karakter)..."
                            className="h-9 w-full rounded-lg border border-[#DBDBDB] bg-white px-3 text-[#262626] focus:border-[#0095F6] focus:outline-none"
                          />
                          <textarea
                            rows={2}
                            value={ib.replyText}
                            onChange={(e) =>
                              setProfile((p) => ({
                                ...p,
                                iceBreakers: p.iceBreakers.map((item) =>
                                  item.id === ib.id
                                    ? { ...item, replyText: e.target.value }
                                    : item
                                ),
                              }))
                            }
                            placeholder="Balasan DM otomatis saat pertanyaan ini diklik (mendukung @{username})..."
                            className="w-full rounded-lg border border-[#DBDBDB] bg-white p-3 text-[#262626] focus:border-[#0095F6] focus:outline-none"
                          />
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="border-t border-[#EFEFEF] pt-6">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h3 className="text-sm font-bold text-[#262626]">
                        Persistent Menu (Menu Tetap DM)
                      </h3>
                      <p className="mt-0.5 text-[#737373]">
                        Menu garis tiga di pojok kolom ketik DM (maks. 5 item)
                      </p>
                    </div>
                    {profile.persistentMenu.length < 5 && (
                      <button
                        type="button"
                        onClick={() =>
                          setProfile((p) => ({
                            ...p,
                            persistentMenu: [
                              ...p.persistentMenu,
                              {
                                id: `pm-${Date.now().toString(36)}`,
                                type: 'web_url',
                                title: '',
                                url: 'https://',
                              },
                            ],
                          }))
                        }
                        className="h-8 shrink-0 rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] px-3 font-semibold text-[#262626] transition hover:bg-[#EFEFEF]"
                      >
                        + Item Menu
                      </button>
                    )}
                  </div>

                  <div className="mt-4 space-y-3">
                    {profile.persistentMenu.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-[#DBDBDB] p-6 text-center text-[#737373]">
                        Belum ada item Persistent Menu.
                      </p>
                    ) : (
                      profile.persistentMenu.map((item, idx) => (
                        <div
                          key={item.id}
                          className="space-y-2.5 rounded-xl border border-[#DBDBDB] bg-[#FAFAFA] p-4"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[11px] font-semibold text-[#737373]">
                              Menu #{idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setProfile((p) => ({
                                  ...p,
                                  persistentMenu: p.persistentMenu.filter(
                                    (m) => m.id !== item.id
                                  ),
                                }))
                              }
                              className="text-[11px] font-semibold text-[#ED4956] hover:opacity-75"
                            >
                              Hapus
                            </button>
                          </div>

                          <div className="grid gap-2.5 sm:grid-cols-3">
                            <select
                              value={item.type}
                              onChange={(e) =>
                                setProfile((p) => ({
                                  ...p,
                                  persistentMenu: p.persistentMenu.map((m) =>
                                    m.id === item.id
                                      ? {
                                          ...m,
                                          type: e.target.value as
                                            | 'web_url'
                                            | 'postback',
                                        }
                                      : m
                                  ),
                                }))
                              }
                              className="h-9 rounded-lg border border-[#DBDBDB] bg-white px-2.5 text-[#262626] focus:border-[#0095F6] focus:outline-none"
                            >
                              <option value="web_url">Buka Link URL</option>
                              <option value="postback">Balasan Otomatis</option>
                            </select>

                            <input
                              type="text"
                              maxLength={30}
                              value={item.title}
                              onChange={(e) =>
                                setProfile((p) => ({
                                  ...p,
                                  persistentMenu: p.persistentMenu.map((m) =>
                                    m.id === item.id
                                      ? { ...m, title: e.target.value }
                                      : m
                                  ),
                                }))
                              }
                              placeholder="Judul tombol (maks 30)..."
                              className="h-9 sm:col-span-2 rounded-lg border border-[#DBDBDB] bg-white px-3 text-[#262626] focus:border-[#0095F6] focus:outline-none"
                            />
                          </div>

                          {item.type === 'web_url' ? (
                            <input
                              type="url"
                              value={item.url ?? ''}
                              onChange={(e) =>
                                setProfile((p) => ({
                                  ...p,
                                  persistentMenu: p.persistentMenu.map((m) =>
                                    m.id === item.id
                                      ? { ...m, url: e.target.value }
                                      : m
                                  ),
                                }))
                              }
                              placeholder="https://..."
                              className="h-9 w-full rounded-lg border border-[#DBDBDB] bg-white px-3 font-mono text-[#262626] focus:border-[#0095F6] focus:outline-none"
                            />
                          ) : (
                            <textarea
                              rows={2}
                              value={item.replyText ?? ''}
                              onChange={(e) =>
                                setProfile((p) => ({
                                  ...p,
                                  persistentMenu: p.persistentMenu.map((m) =>
                                    m.id === item.id
                                      ? { ...m, replyText: e.target.value }
                                      : m
                                  ),
                                }))
                              }
                              placeholder="Balasan DM saat tombol menu diklik..."
                              className="w-full rounded-lg border border-[#DBDBDB] bg-white p-3 text-[#262626] focus:border-[#0095F6] focus:outline-none"
                            />
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EFEFEF] pt-5">
                  <button
                    type="button"
                    onClick={() => {
                      setSimMode('ice_breaker');
                      setSimProfileInteraction(null);
                    }}
                    className="text-xs font-semibold text-[#0095F6] hover:underline"
                  >
                    Uji di Simulator →
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSaveProfile(false)}
                      className="h-9 rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] px-4 font-semibold text-[#262626] transition hover:bg-[#EFEFEF]"
                    >
                      Simpan Lokal
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveProfile(true)}
                      className="h-9 rounded-lg bg-[#0095F6] px-4 font-semibold text-white transition hover:bg-[#1877F2]"
                    >
                      Simpan &amp; Sinkron ke IG
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: LOGS */}
            {activeTab === 'logs' && (
              <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xs">
                <div className="flex items-center justify-between border-b border-[#EFEFEF] px-5 py-3.5">
                  <span className="text-xs font-bold text-[#262626]">
                    Riwayat Webhook Terbaru
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRefreshLogs}
                      disabled={logsLoading}
                      className="h-8 rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] px-3 text-xs font-semibold text-[#262626] transition hover:bg-[#EFEFEF]"
                    >
                      {logsLoading ? 'Memuat...' : 'Segarkan'}
                    </button>
                    {logs.length > 0 && (
                      <button
                        type="button"
                        onClick={handleClearLogs}
                        className="h-8 rounded-lg px-3 text-xs font-semibold text-[#ED4956] transition hover:bg-[#ED4956]/10"
                      >
                        Bersihkan
                      </button>
                    )}
                  </div>
                </div>

                {logs.length === 0 ? (
                  <div className="px-6 py-16 text-center text-xs text-[#737373]">
                    Belum ada aktivitas event yang diproses.
                  </div>
                ) : (
                  <div className="divide-y divide-[#EFEFEF]">
                    {logs.map((log) => (
                      <div key={log.id} className="space-y-2 p-4 sm:px-5 text-xs">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-start gap-3">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EFEFEF] font-mono text-[11px] font-bold text-[#262626]">
                              {log.username.slice(0, 2).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="text-[#262626]">
                                <span className="font-bold">
                                  {toSafeText(log.username)}
                                </span>{' '}
                                <span className="rounded bg-[#EFEFEF] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#737373]">
                                  {toSafeText(log.eventType)}
                                </span>{' '}
                                <span className="break-words">
                                  &ldquo;{toSafeText(log.commentText)}&rdquo;
                                </span>
                              </p>
                              <div className="mt-1 flex items-center gap-2 text-[11px] text-[#737373]">
                                <span>Rule: {toSafeText(log.ruleName)}</span>
                                <span>·</span>
                                <time>
                                  {new Date(log.timestamp).toLocaleTimeString(
                                    'id-ID',
                                    {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                      second: '2-digit',
                                    }
                                  )}
                                </time>
                              </div>
                            </div>
                          </div>

                          <span
                            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                              log.status === 'sent'
                                ? 'bg-emerald-50 text-emerald-700'
                                : log.status === 'gate_sent'
                                  ? 'bg-amber-50 text-amber-800'
                                  : log.status === 'partial'
                                    ? 'bg-amber-50 text-amber-700'
                                    : 'bg-[#ED4956]/10 text-[#ED4956]'
                            }`}
                          >
                            {log.status === 'sent'
                              ? 'Terkirim'
                              : log.status === 'gate_sent'
                                ? 'Gate Terkirim'
                                : log.status === 'partial'
                                  ? 'DM Terkirim'
                                  : 'Gagal'}
                          </span>
                        </div>

                        {log.errorDetail && (
                          <p className="rounded-lg bg-[#ED4956]/10 px-3 py-2 font-mono text-[11px] text-[#ED4956]">
                            {toSafeText(log.errorDetail)}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: LEADS */}
            {activeTab === 'leads' && (
              <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xs">
                <LeadsPanel accountId={activeAccountId || 'default'} />
              </div>
            )}

            {/* TAB 5: WEBHOOK & API SETTINGS */}
            {activeTab === 'settings' && (
              <div className="space-y-4">
                <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-2xs sm:p-6">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#262626]">
                      Callback URL Webhook
                    </h3>
                    <span className="rounded bg-[#EFEFEF] px-2 py-0.5 font-mono text-[10px] font-medium text-[#737373]">
                      GET · POST
                    </span>
                  </div>

                  <div className="mt-3 flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={webhookUrl}
                      onFocus={(e) => e.currentTarget.select()}
                      className="h-9 w-full rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] px-3 font-mono text-xs text-[#262626] focus:border-[#0095F6] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleCopyWebhook}
                      className="h-9 shrink-0 rounded-lg bg-[#0095F6] px-4 text-xs font-semibold text-white transition hover:bg-[#1877F2]"
                    >
                      {copied ? 'Tersalin' : 'Salin'}
                    </button>
                  </div>

                  <p className="mt-3 text-xs leading-relaxed text-[#737373]">
                    Aktifkan langganan field{' '}
                    <code className="rounded bg-[#EFEFEF] px-1.5 py-0.5 font-mono text-[11px] text-[#262626]">
                      comments
                    </code>
                    ,{' '}
                    <code className="rounded bg-[#EFEFEF] px-1.5 py-0.5 font-mono text-[11px] text-[#262626]">
                      messages
                    </code>{' '}
                    dan{' '}
                    <code className="rounded bg-[#EFEFEF] px-1.5 py-0.5 font-mono text-[11px] text-[#262626]">
                      live_comments
                    </code>{' '}
                    pada{' '}
                    <span className="font-semibold text-[#262626]">
                      Meta Developer Dashboard
                    </span>
                    .
                  </p>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#EFEFEF] pt-4 text-xs text-[#737373]">
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                      <span>
                        Storage:{' '}
                        <strong className="font-mono font-semibold text-[#262626]">
                          {storageDriver}
                        </strong>
                      </span>
                      <span>
                        Jeda balas:{' '}
                        <strong className="font-mono font-semibold text-[#262626]">
                          {humanDelaySummary}
                        </strong>
                      </span>
                    </div>
                    <a
                      href="/api/health"
                      target="_blank"
                      rel="noreferrer"
                      className="font-mono text-xs font-semibold text-[#0095F6] hover:underline"
                    >
                      /api/health ↗
                    </a>
                  </div>
                </div>

                <div className="rounded-2xl border border-[#DBDBDB] bg-white p-5 sm:p-6">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#262626]">
                      Status Kredensial &amp; Token
                    </h3>
                    <span className="font-mono text-[11px] text-[#737373]">
                      {tokenType}
                    </span>
                  </div>

                  <dl className="mt-4 divide-y divide-[#EFEFEF] text-xs">
                    <EnvRow
                      name="WEBHOOK_VERIFY_TOKEN"
                      valid={checks.verifyToken}
                      detail={checks.verifyToken ? 'Terisi' : 'Kosong'}
                    />
                    <EnvRow
                      name="INSTAGRAM_APP_SECRET"
                      valid={checks.appSecret}
                      detail={
                        checks.appSecret ? '32 karakter' : 'Harus 32 karakter'
                      }
                    />
                    <EnvRow
                      name={`TOKEN (${tokenType.split(' ')[0]})`}
                      valid={
                        checks.accessToken && tokenHealth.status !== 'expired'
                      }
                      detail={formatTokenBadge(checks.accessToken, tokenHealth)}
                    />
                  </dl>
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Live Simulator Panel (5 Cols) */}
          <div className="lg:sticky lg:top-20 lg:col-span-5">
            <div className="overflow-hidden rounded-2xl border border-gray-200/90 bg-white shadow-2xs">
              {/* Simulator Header */}
              <div className="flex items-center justify-between border-b border-gray-100 px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[#0095F6]" />
                  <h2 className="text-xs font-bold text-gray-900">
                    Simulator Instagram Direct &amp; Event
                  </h2>
                </div>
                <span className="rounded-md bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-600">
                  Live Preview
                </span>
              </div>

              {/* Simulator Controls */}
              <div className="space-y-3.5 border-b border-gray-100 bg-gray-50/70 p-5">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600">
                    Skenario Pengujian
                  </label>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {(
                      [
                        ['comment', 'Komentar'],
                        ['dm', 'DM Masuk'],
                        ['story_mention', 'Story Mention'],
                        ['live_comment', 'IG Live'],
                        ['ice_breaker', 'Ice Breaker'],
                      ] as [SimulatorMode, string][]
                    ).map(([modeKey, label]) => (
                      <button
                        key={modeKey}
                        type="button"
                        onClick={() => {
                          setSimMode(modeKey);
                          setSimGateUnlocked(false);
                          setSimSelectedQuickReply(null);
                          setSimProfileInteraction(null);
                        }}
                        className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold transition ${
                          simMode === modeKey
                            ? 'bg-gray-900 text-white shadow-2xs'
                            : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div
                  className={`grid gap-3 ${
                    simMode === 'comment' ? 'sm:grid-cols-2' : 'grid-cols-1'
                  }`}
                >
                  <div>
                    <label
                      htmlFor="sim-user"
                      className="block text-[11px] font-semibold text-gray-600"
                    >
                      Username Pengirim
                    </label>
                    <input
                      id="sim-user"
                      type="text"
                      value={sampleUsername}
                      onChange={(e) => setSampleUsername(e.target.value)}
                      placeholder="budi_santoso"
                      className="mt-1 h-9 w-full rounded-lg border border-gray-200 bg-white px-3 font-mono text-xs text-gray-900 focus:border-[#0095F6] focus:outline-none"
                    />
                  </div>

                  {simMode === 'comment' && (
                    <div>
                      <label
                        htmlFor="sim-media"
                        className="block text-[11px] font-semibold text-gray-600"
                      >
                        Media ID (Opsional)
                      </label>
                      <input
                        id="sim-media"
                        type="text"
                        value={sampleMediaId}
                        onChange={(e) => setSampleMediaId(e.target.value)}
                        placeholder="Semua post"
                        className="mt-1 h-9 w-full rounded-lg border border-gray-200 bg-white px-3 font-mono text-xs text-gray-900 focus:border-[#0095F6] focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                {simMode !== 'ice_breaker' && (
                  <div>
                    <label
                      htmlFor="sim-comment"
                      className="block text-[11px] font-semibold text-gray-600"
                    >
                      {simMode === 'story_mention'
                        ? 'Teks Story (opsional)'
                        : simMode === 'dm'
                          ? 'Isi DM Masuk'
                          : simMode === 'live_comment'
                            ? 'Komentar IG Live Masuk'
                            : 'Simulasi Komentar Masuk'}
                    </label>
                    <input
                      id="sim-comment"
                      type="text"
                      value={sampleComment}
                      onChange={(e) => {
                        setSampleComment(e.target.value);
                        setSimGateUnlocked(false);
                        setSimSelectedQuickReply(null);
                      }}
                      placeholder={
                        simMode === 'story_mention'
                          ? 'Kosongkan untuk mention biasa...'
                          : 'Ketik teks simulasi...'
                      }
                      className="mt-1 h-9 w-full rounded-lg border border-gray-200 bg-white px-3 text-xs text-gray-900 placeholder-gray-400 focus:border-[#0095F6] focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {/* Simulator Preview Viewport */}
              <div className="p-5">
                {simMode === 'ice_breaker' ? (
                  <div className="space-y-3 text-xs">
                    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
                      <div className="border-b border-gray-100 bg-gray-50/60 px-4 py-2.5 text-center">
                        <p className="font-bold text-gray-900">
                          {tokenHealth.username || 'akun_anda'}
                        </p>
                        <p className="text-[10px] text-gray-500">
                          Klik pertanyaan pembuka untuk simulasi
                        </p>
                      </div>

                      <div className="space-y-2 p-4">
                        {profile.iceBreakers.length === 0 ? (
                          <p className="py-4 text-center text-gray-500">
                            Belum ada Ice Breaker diatur.
                          </p>
                        ) : (
                          profile.iceBreakers.map((ib) => (
                            <button
                              key={ib.id}
                              type="button"
                              onClick={() =>
                                setSimProfileInteraction({
                                  label: ib.question,
                                  response: formatMessageTemplate(
                                    ib.replyText,
                                    {
                                      username: sampleUsername,
                                      comment: ib.question,
                                    }
                                  ),
                                })
                              }
                              className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2 text-left font-medium text-gray-800 transition hover:border-[#0095F6] hover:bg-white"
                            >
                              {ib.question}
                            </button>
                          ))
                        )}

                        {simProfileInteraction && (
                          <div className="space-y-2 pt-2">
                            <div className="flex justify-start">
                              <div className="max-w-[80%] rounded-2xl rounded-bl-sm bg-gray-100 px-3.5 py-2 text-gray-900">
                                {simProfileInteraction.label}
                              </div>
                            </div>
                            <div className="flex justify-end">
                              <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#0095F6] px-3.5 py-2 whitespace-pre-line text-white">
                                {simProfileInteraction.response}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>

                      {profile.persistentMenu.length > 0 && (
                        <div className="border-t border-gray-100 bg-gray-50 p-3.5">
                          <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-gray-500">
                            Persistent Menu (≡)
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {profile.persistentMenu.map((pm) => (
                              <button
                                key={pm.id}
                                type="button"
                                onClick={() =>
                                  setSimProfileInteraction({
                                    label: pm.title,
                                    response:
                                      pm.type === 'web_url'
                                        ? `Membuka URL: ${pm.url}`
                                        : formatMessageTemplate(
                                            pm.replyText ?? '',
                                            {
                                              username: sampleUsername,
                                              comment: pm.title,
                                            }
                                          ),
                                  })
                                }
                                className="rounded-full border border-gray-200 bg-white px-3 py-1 text-[11px] font-semibold text-[#0095F6] transition hover:border-[#0095F6]"
                              >
                                {pm.title}{' '}
                                {pm.type === 'web_url' ? '↗' : ''}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ) : !simulationResult ? (
                  <p className="py-8 text-center text-xs text-gray-500">
                    Ketik contoh teks di atas untuk melihat pratinjau balasan.
                  </p>
                ) : simulationResult.matched ? (
                  <div className="space-y-4">
                    {/* Matched Rule Status */}
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-600">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        Cocok: &ldquo;{simulationResult.rule.name}&rdquo;
                      </span>
                      {simulationResult.rule.publicReplies.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setReplyIndex((i) => i + 1)}
                          className="font-semibold text-[#0095F6] hover:underline"
                        >
                          Acak balasan ↻
                        </button>
                      )}
                    </div>

                    {/* Comment Thread Preview */}
                    {(simMode === 'comment' || simMode === 'live_comment') && (
                      <div className="rounded-xl bg-gray-50 p-3.5">
                        <p className="mb-2.5 text-[10px] font-bold uppercase tracking-wider text-gray-500">
                          {simMode === 'live_comment'
                            ? 'Obrolan Siaran Langsung (IG Live)'
                            : 'Kolom Komentar Postingan'}
                        </p>

                        <div className="flex items-start gap-2.5 text-xs">
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gray-200 text-[10px] font-bold text-gray-800">
                            {(sampleUsername || 'U').slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-gray-900">
                              <span className="font-bold">
                                {sampleUsername || 'pengguna'}
                              </span>{' '}
                              {sampleComment}
                            </p>
                            <span className="text-[10px] text-gray-400">
                              Baru saja
                            </span>
                          </div>
                        </div>

                        {simulationResult.formattedPublicReply && (
                          <div className="mt-3 ml-7 flex items-start gap-2 border-l-2 border-gray-200 pl-3 text-xs">
                            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-amber-500 via-pink-500 to-purple-600 text-[9px] font-bold text-white">
                              IG
                            </div>
                            <div className="min-w-0">
                              <p className="text-gray-900">
                                <span className="font-bold">
                                  {tokenHealth.username || 'akun_anda'}
                                </span>{' '}
                                {simulationResult.formattedPublicReply}
                              </p>
                              <span className="text-[10px] text-gray-400">
                                Otomatis · Baru saja
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Direct Message Window */}
                    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
                      <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50/50 px-3.5 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-gray-200 text-[10px] font-bold text-gray-800">
                            {(sampleUsername || 'U').slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <p className="text-xs font-bold leading-none text-gray-900">
                              {sampleUsername || 'pengguna'}
                            </p>
                            <p className="mt-0.5 text-[10px] text-gray-500">
                              Instagram Direct
                            </p>
                          </div>
                        </div>
                        <span className="rounded bg-gray-100 px-2 py-0.5 font-mono text-[10px] text-gray-600">
                          {simMode === 'comment' || simMode === 'live_comment'
                            ? 'Private Reply'
                            : TRIGGER_LABELS[simMode]}
                        </span>
                      </div>

                      <div className="space-y-3 bg-white p-3.5">
                        <div className="text-center text-[10px] text-gray-400">
                          {simMode === 'story_mention'
                            ? `@${sampleUsername || 'pengguna'} menyebut Anda di cerita`
                            : simMode === 'dm'
                              ? 'Pesan langsung masuk'
                              : simMode === 'live_comment'
                                ? 'Membalas komentar IG Live'
                                : 'Membalas komentar di postingan Anda'}
                        </div>

                        {(simMode === 'dm' || simMode === 'story_mention') &&
                          sampleComment.trim() && (
                            <div className="flex justify-start">
                              <div className="max-w-[80%] rounded-2xl rounded-bl-sm bg-gray-100 px-3.5 py-2 text-xs text-gray-900">
                                {sampleComment}
                              </div>
                            </div>
                          )}

                        {/* Follow Gate Bubble */}
                        {simulationResult.rule.followGateEnabled && (
                          <div className="flex justify-end">
                            <div className="max-w-[85%] overflow-hidden rounded-2xl rounded-br-sm border border-amber-200 bg-amber-50 text-xs text-gray-900">
                              <p className="px-3.5 py-2.5 whitespace-pre-line leading-relaxed">
                                {simulationResult.formattedGateText}
                              </p>
                              <button
                                type="button"
                                onClick={() => setSimGateUnlocked((v) => !v)}
                                className="w-full border-t border-amber-200 bg-white px-3 py-2 text-center font-semibold text-[#0095F6] transition hover:bg-gray-50"
                              >
                                {simGateUnlocked
                                  ? 'Sudah Dikonfirmasi (Reset ↻)'
                                  : simulationResult.rule
                                      .followGateButtonLabel ||
                                    'Saya Sudah Follow ✅'}
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Outgoing DM Bubble / Carousel */}
                        {(!simulationResult.rule.followGateEnabled ||
                          simGateUnlocked) && (
                          <>
                            {simulationResult.rule.dmFormat === 'carousel' &&
                            simulationResult.formattedCards.length > 0 ? (
                              <div className="flex gap-2.5 overflow-x-auto pb-1">
                                {simulationResult.formattedCards.map((card) => (
                                  <div
                                    key={card.id}
                                    className="w-48 shrink-0 overflow-hidden rounded-xl border border-gray-200 bg-white text-xs"
                                  >
                                    {card.imageUrl && (
                                      <div className="truncate border-b border-gray-100 bg-gray-50 px-3 py-1.5 font-mono text-[10px] text-gray-500">
                                        IMG: {card.imageUrl}
                                      </div>
                                    )}
                                    <div className="p-3">
                                      <p className="font-bold text-gray-900">
                                        {card.title}
                                      </p>
                                      {card.subtitle && (
                                        <p className="mt-0.5 text-[11px] text-gray-500">
                                          {card.subtitle}
                                        </p>
                                      )}
                                    </div>
                                    {card.buttonLabel && (
                                      <div className="border-t border-gray-100 bg-gray-50 py-2 text-center font-semibold text-[#0095F6]">
                                        {card.buttonLabel} ↗
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="flex justify-end">
                                <div className="max-w-[85%] overflow-hidden rounded-2xl rounded-br-sm bg-[#0095F6] text-xs text-white shadow-2xs">
                                  <p className="px-3.5 py-2.5 whitespace-pre-line leading-relaxed">
                                    {simulationResult.formattedDm}
                                  </p>
                                  {simulationResult.rule.ctaLabel &&
                                    simulationResult.rule.ctaUrl && (
                                      <div className="border-t border-blue-400/30 bg-white px-3 py-2 text-center font-semibold text-[#0095F6]">
                                        {simulationResult.rule.ctaLabel}
                                      </div>
                                    )}
                                </div>
                              </div>
                            )}

                            {/* Interactive Quick Replies */}
                            {(simulationResult.rule.quickReplies?.length ??
                              0) > 0 && (
                              <div className="space-y-2 pt-1">
                                <div className="flex flex-wrap justify-end gap-1.5">
                                  {simulationResult.rule.quickReplies!.map(
                                    (qr) => (
                                      <button
                                        key={qr.id}
                                        type="button"
                                        onClick={() =>
                                          setSimSelectedQuickReply(qr)
                                        }
                                        className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                                          simSelectedQuickReply?.id === qr.id
                                            ? 'border-[#0095F6] bg-[#0095F6] text-white'
                                            : 'border-[#0095F6] bg-white text-[#0095F6] hover:bg-sky-50'
                                        }`}
                                      >
                                        {qr.title}
                                      </button>
                                    )
                                  )}
                                </div>

                                {simSelectedQuickReply && (
                                  <div className="space-y-2 pt-1">
                                    <div className="flex justify-start">
                                      <div className="rounded-2xl rounded-bl-sm bg-gray-100 px-3 py-1.5 text-xs text-gray-900">
                                        {simSelectedQuickReply.title}
                                      </div>
                                    </div>
                                    <div className="flex justify-end">
                                      <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#0095F6] px-3.5 py-2 text-xs whitespace-pre-line text-white">
                                        {formatMessageTemplate(
                                          simSelectedQuickReply.replyText,
                                          {
                                            username: sampleUsername,
                                            comment:
                                              simSelectedQuickReply.title,
                                          }
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50 px-4 py-8 text-center text-xs text-gray-500">
                    Tidak ada rule {TRIGGER_LABELS[simMode]} aktif yang cocok
                    dengan event ini.
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

function formatTokenBadge(hasToken: boolean, health: TokenHealthInfo): string {
  if (!hasToken || health.status === 'unconfigured') return 'Kosong';
  if (health.status === 'expired') return 'Kedaluwarsa';
  if (health.neverExpires) return 'Aktif (Permanent)';
  if (typeof health.daysRemaining === 'number') {
    return `Aktif · Sisa ${health.daysRemaining} hari`;
  }
  return 'Terisi';
}

function RuleEditorForm({
  title,
  draft,
  onChange,
  onInsertPlaceholder,
  onSubmit,
  onCancel,
  mediaList,
  mediaLoading,
  mediaError,
  onLoadMedia,
}: {
  title: string;
  draft: RuleDraft;
  onChange: (next: RuleDraft) => void;
  onInsertPlaceholder: (token: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onCancel: () => void;
  mediaList: InstagramMediaItem[];
  mediaLoading: boolean;
  mediaError: string;
  onLoadMedia: () => void;
}) {
  return (
    <form onSubmit={onSubmit} className="space-y-4 text-xs">
      <div className="flex items-center justify-between border-b border-[#EFEFEF] pb-3.5">
        <h3 className="text-sm font-bold text-[#262626]">{title}</h3>
        <button
          type="button"
          onClick={onCancel}
          className="font-semibold text-[#737373] hover:text-[#262626]"
        >
          Batal
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label className="block font-semibold text-[#262626]">
            Nama Automasi
          </label>
          <input
            type="text"
            required
            value={draft.name}
            onChange={(e) => onChange({ ...draft, name: e.target.value })}
            placeholder="Misal: Katalog Produk"
            className="mt-1.5 h-9 w-full rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] px-3 text-[#262626] focus:border-[#0095F6] focus:bg-white focus:outline-none"
          />
        </div>

        <div>
          <label className="block font-semibold text-[#262626]">
            Pemicu Event
          </label>
          <select
            value={draft.triggerType}
            onChange={(e) =>
              onChange({
                ...draft,
                triggerType: e.target.value as TriggerType,
              })
            }
            className="mt-1.5 h-9 w-full rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] px-2.5 text-[#262626] focus:border-[#0095F6] focus:bg-white focus:outline-none"
          >
            <option value="comment">Komentar Post / Reels</option>
            <option value="dm">DM Masuk</option>
            <option value="story_mention">Story Mention</option>
            <option value="live_comment">Komentar IG Live</option>
          </select>
        </div>

        <div>
          <label className="block font-semibold text-[#262626]">
            Mode Pencocokan
          </label>
          <select
            value={draft.matchMode}
            onChange={(e) =>
              onChange({ ...draft, matchMode: e.target.value as MatchMode })
            }
            className="mt-1.5 h-9 w-full rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] px-2.5 text-[#262626] focus:border-[#0095F6] focus:bg-white focus:outline-none"
          >
            <option value="contains">Mengandung kata</option>
            <option value="exact">Sama persis</option>
            <option value="regex">Regex pattern</option>
          </select>
        </div>
      </div>

      <div>
        <label className="block font-semibold text-[#262626]">
          Kata Kunci Pemicu{' '}
          {draft.triggerType === 'story_mention' && (
            <span className="font-normal text-[#737373]">
              (opsional — kosongkan untuk semua Story Mention)
            </span>
          )}
        </label>
        <input
          type="text"
          required={draft.triggerType !== 'story_mention'}
          value={draft.keywordsText}
          onChange={(e) =>
            onChange({ ...draft, keywordsText: e.target.value })
          }
          placeholder={
            draft.matchMode === 'regex'
              ? '\\b(harga|katalog)\\b'
              : 'mau, info, harga, katalog'
          }
          className="mt-1.5 h-9 w-full rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] px-3 font-mono text-[#262626] focus:border-[#0095F6] focus:bg-white focus:outline-none"
        />
      </div>

      {draft.triggerType === 'comment' && (
        <div>
          <div className="flex items-center justify-between">
            <label className="font-semibold text-[#262626]">
              Target Postingan / Reels{' '}
              <span className="font-normal text-[#737373]">(opsional)</span>
            </label>
            <button
              type="button"
              onClick={onLoadMedia}
              disabled={mediaLoading}
              className="text-[11px] font-semibold text-[#0095F6] hover:text-[#1877F2]"
            >
              {mediaLoading ? 'Memuat...' : 'Pilih dari Instagram ↻'}
            </button>
          </div>

          <input
            type="text"
            value={draft.mediaId}
            onChange={(e) => onChange({ ...draft, mediaId: e.target.value })}
            placeholder="Kosongkan untuk semua postingan"
            className="mt-1.5 h-9 w-full rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] px-3 font-mono text-[#262626] focus:border-[#0095F6] focus:bg-white focus:outline-none"
          />

          {mediaError && (
            <p className="mt-1 text-[11px] text-[#ED4956]">{mediaError}</p>
          )}

          {mediaList.length > 0 && (
            <select
              value={draft.mediaId}
              onChange={(e) => onChange({ ...draft, mediaId: e.target.value })}
              className="mt-2 h-9 w-full rounded-lg border border-[#DBDBDB] bg-white px-2.5 text-[11px] text-[#262626]"
            >
              <option value="">— Semua Postingan —</option>
              {mediaList.map((item) => (
                <option key={item.id} value={item.id}>
                  [{item.media_type ?? 'POST'}] {item.id} —{' '}
                  {(item.caption ?? 'Tanpa caption').slice(0, 48)}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      <div>
        <label className="block font-semibold text-[#262626]">
          Format Balasan Instagram Direct
        </label>
        <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-xl border border-[#DBDBDB] bg-[#EFEFEF] p-1">
          {(
            [
              ['text', 'Teks Biasa'],
              ['cta', 'Kartu + Tombol CTA'],
              ['carousel', 'Carousel Produk'],
            ] as [DmMessageFormat, string][]
          ).map(([fmt, label]) => (
            <button
              key={fmt}
              type="button"
              onClick={() => onChange({ ...draft, dmFormat: fmt })}
              className={`h-8 rounded-lg font-semibold transition ${
                draft.dmFormat === fmt
                  ? 'bg-white text-[#262626] shadow-xs'
                  : 'text-[#737373] hover:text-[#262626]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {draft.dmFormat === 'carousel' ? (
        <div className="space-y-3 rounded-xl border border-[#DBDBDB] bg-[#FAFAFA] p-4">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#262626]">
              Kartu Carousel ({draft.carouselCards.length}/10)
            </span>
            {draft.carouselCards.length < 10 && (
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...draft,
                    carouselCards: [
                      ...draft.carouselCards,
                      {
                        id: `card-${Date.now().toString(36)}`,
                        title: `Produk #${draft.carouselCards.length + 1}`,
                        subtitle: '',
                        imageUrl: '',
                        buttonLabel: 'Buka Link',
                        buttonUrl: 'https://kirimlink.id',
                      },
                    ],
                  })
                }
                className="h-7 rounded-lg border border-[#DBDBDB] bg-white px-2.5 text-[11px] font-semibold text-[#0095F6] hover:bg-[#EFEFEF]"
              >
                + Kartu
              </button>
            )}
          </div>

          <div className="space-y-3">
            {draft.carouselCards.map((card, cIdx) => (
              <div
                key={card.id}
                className="space-y-2.5 rounded-xl border border-[#DBDBDB] bg-white p-3.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-semibold text-[#737373]">
                    Kartu #{cIdx + 1}
                  </span>
                  {draft.carouselCards.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...draft,
                          carouselCards: draft.carouselCards.filter(
                            (c) => c.id !== card.id
                          ),
                        })
                      }
                      className="text-[11px] font-semibold text-[#ED4956]"
                    >
                      Hapus
                    </button>
                  )}
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    maxLength={80}
                    required
                    value={card.title}
                    onChange={(e) =>
                      onChange({
                        ...draft,
                        carouselCards: draft.carouselCards.map((c) =>
                          c.id === card.id
                            ? { ...c, title: e.target.value }
                            : c
                        ),
                      })
                    }
                    placeholder="Judul kartu (maks 80)..."
                    className="h-9 rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] px-3 text-[#262626] focus:border-[#0095F6] focus:bg-white focus:outline-none"
                  />
                  <input
                    type="text"
                    maxLength={80}
                    value={card.subtitle ?? ''}
                    onChange={(e) =>
                      onChange({
                        ...draft,
                        carouselCards: draft.carouselCards.map((c) =>
                          c.id === card.id
                            ? { ...c, subtitle: e.target.value }
                            : c
                        ),
                      })
                    }
                    placeholder="Subjudul / harga (opsional)..."
                    className="h-9 rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] px-3 text-[#262626] focus:border-[#0095F6] focus:bg-white focus:outline-none"
                  />
                </div>

                <input
                  type="url"
                  value={card.imageUrl ?? ''}
                  onChange={(e) =>
                    onChange({
                      ...draft,
                      carouselCards: draft.carouselCards.map((c) =>
                        c.id === card.id
                          ? { ...c, imageUrl: e.target.value }
                          : c
                      ),
                    })
                  }
                  placeholder="URL Gambar HTTPS (opsional)"
                  className="h-9 w-full rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] px-3 font-mono text-[#262626] focus:border-[#0095F6] focus:bg-white focus:outline-none"
                />

                <div className="grid gap-2.5 sm:grid-cols-3">
                  <input
                    type="text"
                    maxLength={20}
                    value={card.buttonLabel ?? ''}
                    onChange={(e) =>
                      onChange({
                        ...draft,
                        carouselCards: draft.carouselCards.map((c) =>
                          c.id === card.id
                            ? { ...c, buttonLabel: e.target.value }
                            : c
                        ),
                      })
                    }
                    placeholder="Label tombol"
                    className="h-9 rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] px-3 text-[#262626] focus:border-[#0095F6] focus:bg-white focus:outline-none"
                  />
                  <input
                    type="url"
                    value={card.buttonUrl ?? ''}
                    onChange={(e) =>
                      onChange({
                        ...draft,
                        carouselCards: draft.carouselCards.map((c) =>
                          c.id === card.id
                            ? { ...c, buttonUrl: e.target.value }
                            : c
                        ),
                      })
                    }
                    placeholder="https://..."
                    className="h-9 sm:col-span-2 rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] px-3 font-mono text-[#262626] focus:border-[#0095F6] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="font-semibold text-[#262626]">
              Pesan Instagram Direct (DM)
            </label>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-[#737373]">Variabel:</span>
              {['@{username}', '{comment}'].map((token) => (
                <button
                  key={token}
                  type="button"
                  onClick={() => onInsertPlaceholder(token)}
                  className="rounded-md bg-[#EFEFEF] px-2 py-0.5 font-mono text-[10px] font-medium text-[#262626] transition hover:bg-[#DBDBDB]"
                >
                  {token}
                </button>
              ))}
            </div>
          </div>
          <textarea
            rows={3}
            required
            value={draft.dmText}
            onChange={(e) => onChange({ ...draft, dmText: e.target.value })}
            placeholder="Tulis isi DM yang akan dikirim otomatis..."
            className="mt-1.5 w-full rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] p-3 text-[#262626] focus:border-[#0095F6] focus:bg-white focus:outline-none"
          />

          {draft.dmFormat === 'cta' && (
            <div className="mt-3 grid gap-3 rounded-xl border border-[#DBDBDB] bg-[#FAFAFA] p-3.5 sm:grid-cols-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#737373]">
                  Label Tombol (maks 20)
                </label>
                <input
                  type="text"
                  maxLength={20}
                  value={draft.ctaLabel}
                  onChange={(e) =>
                    onChange({ ...draft, ctaLabel: e.target.value })
                  }
                  placeholder="Buka Katalog"
                  className="mt-1 h-9 w-full rounded-lg border border-[#DBDBDB] bg-white px-3 text-[#262626] focus:border-[#0095F6] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#737373]">
                  URL Tujuan (HTTPS)
                </label>
                <input
                  type="url"
                  value={draft.ctaUrl}
                  onChange={(e) => onChange({ ...draft, ctaUrl: e.target.value })}
                  placeholder="https://kirimlink.id"
                  className="mt-1 h-9 w-full rounded-lg border border-[#DBDBDB] bg-white px-3 font-mono text-[#262626] focus:border-[#0095F6] focus:outline-none"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Quick Replies */}
      <div className="rounded-xl border border-[#DBDBDB] bg-[#FAFAFA] p-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <span className="font-semibold text-[#262626]">
              Quick Replies (Tombol Pilihan Cepat)
            </span>
            <p className="mt-0.5 text-[11px] text-[#737373]">
              Opsional — gelembung pilihan di bawah pesan DM
            </p>
          </div>
          {draft.quickReplies.length < 13 && (
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...draft,
                  quickReplies: [
                    ...draft.quickReplies,
                    {
                      id: `qr-${Date.now().toString(36)}`,
                      title: '',
                      replyText: 'Ini info detail yang kamu pilih @{username}:',
                    },
                  ],
                })
              }
              className="h-7 shrink-0 rounded-lg border border-[#DBDBDB] bg-white px-2.5 text-[11px] font-semibold text-[#0095F6] hover:bg-[#EFEFEF]"
            >
              + Quick Reply
            </button>
          )}
        </div>

        {draft.quickReplies.length > 0 && (
          <div className="mt-3 space-y-2.5">
            {draft.quickReplies.map((qr) => (
              <div
                key={qr.id}
                className="space-y-2 rounded-xl border border-[#DBDBDB] bg-white p-3"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={20}
                    value={qr.title}
                    onChange={(e) =>
                      onChange({
                        ...draft,
                        quickReplies: draft.quickReplies.map((item) =>
                          item.id === qr.id
                            ? { ...item, title: e.target.value }
                            : item
                        ),
                      })
                    }
                    placeholder="Label tombol (maks 20, misal: Katalog Pria)"
                    className="h-8 flex-1 rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] px-2.5 text-[#262626] focus:border-[#0095F6] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...draft,
                        quickReplies: draft.quickReplies.filter(
                          (item) => item.id !== qr.id
                        ),
                      })
                    }
                    className="text-[11px] font-semibold text-[#ED4956]"
                  >
                    Hapus
                  </button>
                </div>
                <input
                  type="text"
                  value={qr.replyText}
                  onChange={(e) =>
                    onChange({
                      ...draft,
                      quickReplies: draft.quickReplies.map((item) =>
                        item.id === qr.id
                          ? { ...item, replyText: e.target.value }
                          : item
                      ),
                    })
                  }
                  placeholder="Balasan lanjutan saat tombol ini diklik..."
                  className="h-8 w-full rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] px-2.5 text-[#262626] focus:border-[#0095F6] focus:bg-white focus:outline-none"
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Follow Gate */}
      <div className="rounded-xl border border-[#DBDBDB] bg-[#FAFAFA] p-4">
        <label className="flex cursor-pointer items-center gap-2.5 font-semibold text-[#262626]">
          <input
            type="checkbox"
            checked={draft.followGateEnabled}
            onChange={(e) =>
              onChange({ ...draft, followGateEnabled: e.target.checked })
            }
            className="h-4 w-4 rounded border-[#DBDBDB] text-[#0095F6] focus:ring-0"
          />
          Aktifkan Follow Gate (Two-Step DM sebelum kirim link)
        </label>

        {draft.followGateEnabled && (
          <div className="mt-3 space-y-2.5">
            <textarea
              rows={2}
              value={draft.followGateText}
              onChange={(e) =>
                onChange({ ...draft, followGateText: e.target.value })
              }
              className="w-full rounded-lg border border-[#DBDBDB] bg-white p-2.5 text-[#262626] focus:border-[#0095F6] focus:outline-none"
            />
            <input
              type="text"
              maxLength={20}
              value={draft.followGateButtonLabel}
              onChange={(e) =>
                onChange({
                  ...draft,
                  followGateButtonLabel: e.target.value,
                })
              }
              className="h-9 w-full rounded-lg border border-[#DBDBDB] bg-white px-3 text-[#262626] focus:border-[#0095F6] focus:outline-none"
            />
          </div>
        )}
      </div>

      {draft.triggerType === 'comment' && (
        <div>
          <label className="block font-semibold text-[#262626]">
            Balasan Komentar Publik{' '}
            <span className="font-normal text-[#737373]">
              (opsional, 1 baris = 1 variasi acak)
            </span>
          </label>
          <textarea
            rows={2}
            value={draft.publicRepliesText}
            onChange={(e) =>
              onChange({ ...draft, publicRepliesText: e.target.value })
            }
            placeholder="Cek DM ya @{username} 🙌"
            className="mt-1.5 w-full rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] p-3 text-[#262626] focus:border-[#0095F6] focus:bg-white focus:outline-none"
          />
        </div>
      )}

      <div className="flex items-center justify-end gap-2 border-t border-[#EFEFEF] pt-4">
        <button
          type="button"
          onClick={onCancel}
          className="h-9 rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] px-4 font-semibold text-[#262626] transition hover:bg-[#EFEFEF]"
        >
          Batal
        </button>
        <button
          type="submit"
          className="h-9 rounded-lg bg-[#0095F6] px-4 font-semibold text-white transition hover:bg-[#1877F2]"
        >
          Simpan Automasi
        </button>
      </div>
    </form>
  );
}

function EnvRow({
  name,
  valid,
  detail,
}: {
  name: string;
  valid: boolean;
  detail: string;
}) {
  return (
    <div className="flex items-center justify-between py-2.5 first:pt-0 last:pb-0">
      <dt className="font-mono text-[11px] text-[#262626]">{name}</dt>
      <dd
        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
          valid
            ? 'bg-emerald-50 text-emerald-700'
            : 'bg-[#ED4956]/10 text-[#ED4956]'
        }`}
      >
        {detail}
      </dd>
    </div>
  );
}