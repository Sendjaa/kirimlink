import { kvGetJson, kvSetJson } from '@/lib/storage/kv';

export interface CapturedLeadItem {
  id: string;
  accountId: string;
  senderId: string;
  username: string;
  email?: string;
  whatsapp?: string;
  whatsappDisplay?: string;
  sourceRuleId?: string;
  sourceRuleName?: string;
  lastMessage: string;
  captureCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ExtractedContactInfo {
  email?: string;
  whatsapp?: string;
  whatsappDisplay?: string;
}

const MAX_LEADS_PER_ACCOUNT = 2000;

function sanitizeAccountId(raw?: string): string {
  const clean = (raw || 'default').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  return clean || 'default';
}

function getStorageTargets(accountId?: string) {
  const safeId = sanitizeAccountId(accountId);
  return {
    safeId,
    redisKey: `kirimlink:leads:${safeId}`, localFile: `leads-${safeId}.json`,
  };
}

/**
 * Menormalkan nomor telepon menjadi format digit internasional (contoh: 0812-3456-789 -> 628123456789)
 */
export function normalizeWhatsappNumber(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  // Abaikan jika format menyerupai tanggal/tahun seperti 2026-11-28 atau 12/12/2026
  if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(trimmed)) return undefined;
  if (/^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}$/.test(trimmed)) return undefined;

  let digits = trimmed.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) {
    digits = digits.slice(1);
  }
  digits = digits.replace(/\D/g, '');

  if (digits.startsWith('08')) {
    digits = `62${digits.slice(1)}`; } else if (digits.startsWith('8') && digits.length >= 9 && digits.length <= 13) { digits = `62${digits}`;
  }

  if (digits.length < 9 || digits.length > 15) {
    return undefined;
  }

  return digits;
}

/**
 * Mengekstrak alamat email dan/atau nomor WhatsApp dari teks pesan DM.
 */
export function extractLeadContacts(text: string): ExtractedContactInfo {
  if (!text || !text.trim()) return {};

  const emailMatch = text.match(
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/
  );
  const email = emailMatch?.[0]?.toLowerCase().trim();

  // Hapus email terlebih dahulu agar angka di dalam email tidak terbaca sebagai nomor telepon
  const textWithoutEmail = email ? text.replace(email, ' ') : text;

  const phoneCandidates = textWithoutEmail.match(
    /(?:\+?\d[\d\s().-]{7,18}\d)/g
  );

  let whatsapp: string | undefined;
  let whatsappDisplay: string | undefined;

  if (phoneCandidates) {
    for (const candidate of phoneCandidates) {
      const normalized = normalizeWhatsappNumber(candidate);
      if (normalized) {
        whatsapp = normalized;
        whatsappDisplay = candidate.trim();
        break;
      }
    }
  }

  return {
    email,
    whatsapp,
    whatsappDisplay,
  };
}

export async function getCapturedLeads(
  accountId?: string
): Promise<CapturedLeadItem[]> {
  const { redisKey, localFile } = getStorageTargets(accountId);
  const items = await kvGetJson<CapturedLeadItem[]>(redisKey, localFile);
  if (!Array.isArray(items)) return [];
  return items;
}

export async function upsertCapturedLead(params: {
  accountId?: string;
  senderId: string;
  username?: string;
  email?: string;
  whatsapp?: string;
  whatsappDisplay?: string;
  sourceRuleId?: string;
  sourceRuleName?: string;
  lastMessage: string;
}): Promise<{ lead: CapturedLeadItem; isNew: boolean }> {
  const { safeId, redisKey, localFile } = getStorageTargets(params.accountId);
  const existing = await getCapturedLeads(safeId);
  const now = new Date().toISOString();

  const cleanUsername = (params.username || params.senderId).trim();
  const matchIndex = existing.findIndex(
    (item) =>
      item.senderId === params.senderId ||
      (params.email && item.email && item.email === params.email) ||
      (params.whatsapp && item.whatsapp && item.whatsapp === params.whatsapp)
  );

  if (matchIndex >= 0) {
    const prev = existing[matchIndex];
    const updated: CapturedLeadItem = {
      ...prev,
      username: cleanUsername || prev.username,
      email: params.email || prev.email,
      whatsapp: params.whatsapp || prev.whatsapp,
      whatsappDisplay: params.whatsappDisplay || prev.whatsappDisplay,
      sourceRuleId: params.sourceRuleId || prev.sourceRuleId,
      sourceRuleName: params.sourceRuleName || prev.sourceRuleName,
      lastMessage: params.lastMessage.slice(0, 500),
      captureCount: (prev.captureCount || 1) + 1,
      updatedAt: now,
    };

    const nextList = [
      updated,
      ...existing.filter((_, idx) => idx !== matchIndex),
    ].slice(0, MAX_LEADS_PER_ACCOUNT);

    await kvSetJson(redisKey, localFile, nextList);
    return { lead: updated, isNew: false };
  }

  const created: CapturedLeadItem = {
    id: `lead_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    accountId: safeId,
    senderId: params.senderId,
    username: cleanUsername,
    email: params.email,
    whatsapp: params.whatsapp,
    whatsappDisplay: params.whatsappDisplay,
    sourceRuleId: params.sourceRuleId,
    sourceRuleName: params.sourceRuleName,
    lastMessage: params.lastMessage.slice(0, 500),
    captureCount: 1,
    createdAt: now,
    updatedAt: now,
  };

  const nextList = [created, ...existing].slice(0, MAX_LEADS_PER_ACCOUNT);
  await kvSetJson(redisKey, localFile, nextList);
  return { lead: created, isNew: true };
}

export async function deleteCapturedLead(params: {
  accountId?: string;
  leadId?: string;
}): Promise<number> {
  const { safeId, redisKey, localFile } = getStorageTargets(params.accountId);
  if (!params.leadId) {
    await kvSetJson(redisKey, localFile, []);
    return 0;
  }

  const existing = await getCapturedLeads(safeId);
  const filtered = existing.filter((item) => item.id !== params.leadId);
  await kvSetJson(redisKey, localFile, filtered);
  return filtered.length;
}

function escapeCsvCell(value: string | number | undefined): string {
  const str = value === undefined || value === null ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`; } return str; }  export function buildLeadsCsv(leads: CapturedLeadItem[]): string { const headers = [ 'ID', 'Account ID', 'Username', 'Sender ID', 'Email', 'WhatsApp (Normalized)', 'WhatsApp Link', 'Source Rule', 'Last Message', 'Capture Count', 'Created At', 'Updated At', ];  const rows = leads.map((item) => [ item.id, item.accountId, item.username, item.senderId, item.email ?? '', item.whatsapp ?? '', item.whatsapp ? `https://wa.me/${item.whatsapp}` : '',
    item.sourceRuleName ?? '',
    item.lastMessage,
    item.captureCount,
    item.createdAt,
    item.updatedAt,
  ]);

  return [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ].join('\r\n');
}
