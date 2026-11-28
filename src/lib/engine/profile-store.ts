import { kvGetJson, kvSetJson } from '@/lib/storage/kv';
import type { MessagingProfileConfig } from './rule-types';

const REDIS_KEY = 'kirimlink:messaging_profile';
const LOCAL_FILE = 'messaging-profile.json';

const DEFAULT_PROFILE: MessagingProfileConfig = {
  iceBreakers: [
    {
      id: 'ib-1',
      question: 'Lihat katalog & pricelist terbaru',
      replyText:
        'Halo @{username}! Ini link katalog dan daftar harga terbaru kami: https://kirimlink.id',
    },
    {
      id: 'ib-2',
      question: 'Cara order & info pengiriman',
      replyText:
        'Hai @{username}, pemesanan bisa langsung lewat link di bio atau balas chat ini untuk dibantu admin ya!',
    },
  ],
  persistentMenu: [
    {
      id: 'pm-1',
      type: 'web_url',
      title: 'Buka Website Resmi',
      url: 'https://kirimlink.id',
    },
    {
      id: 'pm-2',
      type: 'postback',
      title: 'Hubungi Admin',
      replyText:
        'Pesanmu sudah diteruskan ke admin @{username}. Mohon tunggu sebentar ya!',
    },
  ],
};

export async function getMessagingProfile(): Promise<MessagingProfileConfig> {
  const stored = await kvGetJson<MessagingProfileConfig>(REDIS_KEY, LOCAL_FILE);
  if (
    stored &&
    Array.isArray(stored.iceBreakers) &&
    Array.isArray(stored.persistentMenu)
  ) {
    return stored;
  }
  return DEFAULT_PROFILE;
}

export async function saveMessagingProfile(
  config: MessagingProfileConfig
): Promise<MessagingProfileConfig> {
  const sanitized: MessagingProfileConfig = {
    iceBreakers: (config.iceBreakers ?? [])
      .map((item, idx) => ({
        id: (item.id || `ib-${idx + 1}`).trim(),
        question: String(item.question ?? '').trim().slice(0, 80),
        replyText: String(item.replyText ?? '').trim(),
      }))
      .filter((item) => item.question && item.replyText)
      .slice(0, 4),
    persistentMenu: (config.persistentMenu ?? [])
      .map((item, idx) => ({
        id: (item.id || `pm-${idx + 1}`).trim(),
        type: (item.type === 'postback' ? 'postback' : 'web_url') as
          | 'web_url'
          | 'postback',
        title: String(item.title ?? '').trim().slice(0, 30),
        url: item.type === 'web_url' ? String(item.url ?? '').trim() : undefined,
        replyText:
          item.type === 'postback'
            ? String(item.replyText ?? '').trim()
            : undefined,
      }))
      .filter((item) =>
        item.type === 'web_url'
          ? Boolean(item.title && item.url)
          : Boolean(item.title && item.replyText)
      )
      .slice(0, 5),
    lastSyncedAt: config.lastSyncedAt,
  };

  await kvSetJson(REDIS_KEY, LOCAL_FILE, sanitized);
  return sanitized;
}
