import { env } from '@/lib/env';
import type {
  CarouselCardItem,
  MessagingProfileConfig,
} from '@/lib/engine/rule-types';

function getAccessToken(): string {
  return (process.env.INSTAGRAM_ACCESS_TOKEN || env.INSTAGRAM_ACCESS_TOKEN || '').trim();
}

function getGraphBaseUrl(): string {
  const token = getAccessToken();
  const host = token.startsWith('IGAA')
    ? 'https://graph.instagram.com'
    : 'https://graph.facebook.com';

  return `${host}/${env.META_GRAPH_VERSION}`;
}

export interface DmCtaButton {
  title: string;
  url: string;
}

export interface DmPostbackButton {
  title: string;
  payload: string;
}

export interface OutboundQuickReply {
  title: string;
  payload: string;
}

export async function sendInstagramMessage(params: {
  igAccountId: string;
  recipient: { comment_id: string } | { id: string };
  messageText: string;
  cta?: DmCtaButton;
  postback?: DmPostbackButton;
  carouselCards?: CarouselCardItem[];
  quickReplies?: OutboundQuickReply[];
}): Promise<{ ok: boolean; messageId?: string; error?: unknown }> {
  const endpoint = `${getGraphBaseUrl()}/${params.igAccountId}/messages`;

  const hasPostback = Boolean(
    params.postback?.title?.trim() && params.postback?.payload?.trim()
  );
  const validCards = (params.carouselCards ?? []).filter((c) =>
    Boolean(c.title?.trim())
  );
  const hasCta = Boolean(params.cta?.title?.trim() && params.cta?.url?.trim());

  let baseMessage: Record<string, unknown>;

  if (hasPostback) {
    baseMessage = {
      attachment: {
        type: 'template',
        payload: {
          template_type: 'generic',
          elements: [
            {
              title: params.messageText.slice(0, 80),
              ...(params.messageText.length > 80
                ? { subtitle: params.messageText.slice(80, 160) }
                : {}),
              buttons: [
                {
                  type: 'postback',
                  title: params.postback!.title.trim().slice(0, 20),
                  payload: params.postback!.payload.trim(),
                },
              ],
            },
          ],
        },
      },
    };
  } else if (validCards.length > 0) {
    baseMessage = {
      attachment: {
        type: 'template',
        payload: {
          template_type: 'generic',
          elements: validCards.slice(0, 10).map((card) => ({
            title: card.title.trim().slice(0, 80),
            ...(card.subtitle?.trim()
              ? { subtitle: card.subtitle.trim().slice(0, 80) }
              : {}),
            ...(card.imageUrl?.trim()
              ? { image_url: card.imageUrl.trim() }
              : {}),
            ...(card.buttonLabel?.trim() && card.buttonUrl?.trim()
              ? {
                  buttons: [
                    {
                      type: 'web_url',
                      url: card.buttonUrl.trim(),
                      title: card.buttonLabel.trim().slice(0, 20),
                    },
                  ],
                }
              : {}),
          })),
        },
      },
    };
  } else if (hasCta) {
    baseMessage = {
      attachment: {
        type: 'template',
        payload: {
          template_type: 'generic',
          elements: [
            {
              title: params.messageText.slice(0, 80),
              ...(params.messageText.length > 80
                ? { subtitle: params.messageText.slice(80, 160) }
                : {}),
              buttons: [
                {
                  type: 'web_url',
                  url: params.cta!.url.trim(),
                  title: params.cta!.title.trim().slice(0, 20),
                },
              ],
            },
          ],
        },
      },
    };
  } else {
    baseMessage = { text: params.messageText };
  }

  const validQuickReplies = (params.quickReplies ?? []).filter((q) =>
    Boolean(q.title?.trim() && q.payload?.trim())
  );

  if (validQuickReplies.length > 0) {
    baseMessage.quick_replies = validQuickReplies.slice(0, 13).map((q) => ({
      content_type: 'text',
      title: q.title.trim().slice(0, 20),
      payload: q.payload.trim(),
    }));
  }

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${getAccessToken()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        recipient: params.recipient,
        message: baseMessage,
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      return { ok: false, error: data };
    }

    return { ok: true, messageId: data.message_id };
  } catch (error) {
    return { ok: false, error };
  }
}

export async function sendPrivateReplyDM(params: {
  igAccountId: string;
  commentId: string;
  messageText: string;
  cta?: DmCtaButton;
  postback?: DmPostbackButton;
  carouselCards?: CarouselCardItem[];
  quickReplies?: OutboundQuickReply[];
}) {
  return sendInstagramMessage({
    igAccountId: params.igAccountId,
    recipient: { comment_id: params.commentId },
    messageText: params.messageText,
    cta: params.cta,
    postback: params.postback,
    carouselCards: params.carouselCards,
    quickReplies: params.quickReplies,
  });
}

export async function replyToPublicComment(params: {
  commentId: string;
  replyText: string;
}): Promise<{ ok: boolean; replyId?: string; error?: unknown }> {
  const endpoint = `${getGraphBaseUrl()}/${params.commentId}/replies`;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${getAccessToken()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: params.replyText,
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      return { ok: false, error: data };
    }

    return { ok: true, replyId: data.id };
  } catch (error) {
    return { ok: false, error };
  }
}

async function resolveMessagingTargets(): Promise<{
  ok: boolean;
  targetIds: string[];
  accessToken: string;
  isInstagramHost: boolean;
  error?: string;
}> {
  const token = getAccessToken();
  const isInstagramHost = token.startsWith('IGAA');
  const baseUrl = getGraphBaseUrl();

  try {
    if (isInstagramHost) {
      const res = await fetch(`${baseUrl}/me?fields=id,user_id,username`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        return {
          ok: false,
          targetIds: [],
          accessToken: token,
          isInstagramHost,
          error:
            data?.error?.message ||
            'Gagal mengambil ID akun dari graph.instagram.com/me.',
        };
      }

      const ids = Array.from(
        new Set(
          [data.user_id, data.id]
            .map((v) => String(v ?? '').trim())
            .filter(Boolean)
        )
      );

      return ids.length > 0
        ? { ok: true, targetIds: ids, accessToken: token, isInstagramHost }
        : {
            ok: false,
            targetIds: [],
            accessToken: token,
            isInstagramHost,
            error: 'ID akun Instagram tidak ditemukan pada token ini.',
          };
    }

    const meRes = await fetch(`${baseUrl}/me?fields=id,name`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    const meData = await meRes.json();
    if (!meRes.ok || !meData?.id) {
      return {
        ok: false,
        targetIds: [],
        accessToken: token,
        isInstagramHost: false,
        error:
          meData?.error?.message ||
          'Token tidak valid atau gagal mengakses /me di Graph API.',
      };
    }

    const accountsRes = await fetch(
      `${baseUrl}/me/accounts?fields=id,name,access_token`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      }
    );
    const accountsData = await accountsRes.json();

    if (accountsRes.ok) {
      const pages = Array.isArray(accountsData.data) ? accountsData.data : [];
      if (pages.length === 0) {
        return {
          ok: false,
          targetIds: [],
          accessToken: token,
          isInstagramHost: false,
          error:
            'Tidak ada Facebook Page ditemukan di /me/accounts. Pastikan izin pages_show_list dicentang.',
        };
      }

      const firstPage = pages[0];
      const pageId = String(firstPage.id ?? '').trim();
      const pageToken = String(firstPage.access_token || token).trim();

      return {
        ok: true,
        targetIds: [pageId],
        accessToken: pageToken,
        isInstagramHost: false,
      };
    }

    return {
      ok: true,
      targetIds: [String(meData.id).trim()],
      accessToken: token,
      isInstagramHost: false,
    };
  } catch (error) {
    return {
      ok: false,
      targetIds: [],
      accessToken: token,
      isInstagramHost,
      error: error instanceof Error ? error.message : 'Network error',
    };
  }
}

export async function syncInstagramMessengerProfile(
  profile: MessagingProfileConfig
): Promise<{ ok: boolean; error?: string }> {
  const token = getAccessToken();
  if (!token) {
    return {
      ok: false,
      error: 'INSTAGRAM_ACCESS_TOKEN belum diisi di .env.local.',
    };
  }

  const resolved = await resolveMessagingTargets();
  if (!resolved.ok || resolved.targetIds.length === 0) {
    return {
      ok: false,
      error: resolved.error || 'Gagal mendapatkan ID target Instagram.',
    };
  }

  const baseUrl = getGraphBaseUrl();
  const hasItems =
    profile.iceBreakers.length > 0 || profile.persistentMenu.length > 0;

  const payload: Record<string, unknown> = resolved.isInstagramHost
    ? {}
    : { platform: 'instagram' };

  if (profile.iceBreakers.length > 0) {
    payload.ice_breakers = profile.iceBreakers.slice(0, 4).map((ib) => ({
      question: ib.question.trim().slice(0, 80),
      payload: `ICE_BREAKER:${ib.id}`,
    }));
  }

  if (profile.persistentMenu.length > 0) {
    payload.persistent_menu = [
      {
        locale: 'default',
        composer_input_disabled: false,
        call_to_actions: profile.persistentMenu.slice(0, 5).map((item) =>
          item.type === 'web_url'
            ? {
                type: 'web_url',
                title: item.title.trim().slice(0, 30),
                url: item.url?.trim(),
              }
            : {
                type: 'postback',
                title: item.title.trim().slice(0, 30),
                payload: `MENU_ITEM:${item.id}`,
              }
        ),
      },
    ];
  }

  const fieldsToDelete: string[] = [];
  if (profile.iceBreakers.length === 0) fieldsToDelete.push('ice_breakers');
  if (profile.persistentMenu.length === 0)
    fieldsToDelete.push('persistent_menu');

  let lastError = 'Meta API menolak pembaruan Ice Breakers / Persistent Menu.';

  for (const targetId of resolved.targetIds) {
    const endpoint = `${baseUrl}/${targetId}/messenger_profile`;

    try {
      if (hasItems) {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resolved.accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });

        const data = await response.json();
        if (!response.ok) {
          const metaMsg = data?.error?.message || lastError;
          lastError = `${metaMsg} (Target ID: ${targetId})`;
          continue;
        }
      }

      if (fieldsToDelete.length > 0) {
        const delRes = await fetch(endpoint, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${resolved.accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            ...(resolved.isInstagramHost ? {} : { platform: 'instagram' }),
            fields: fieldsToDelete,
          }),
        });

        if (!delRes.ok && !hasItems) {
          const delData = await delRes.json();
          lastError =
            delData?.error?.message ||
            `Gagal menghapus field lama (Target ID: ${targetId})`;
          continue;
        }
      }

      return { ok: true };
    } catch (error) {
      lastError = error instanceof Error ? error.message : 'Network error';
    }
  }

  return { ok: false, error: lastError };
}

export async function inspectInstagramSender(igSid: string): Promise<{
  username?: string;
  isFollowing?: boolean;
}> {
  const token = getAccessToken();
  if (!token || !igSid) return {};

  try {
    const endpoint = `${getGraphBaseUrl()}/${igSid}?fields=username,name,is_user_follow_business`;
    const response = await fetch(endpoint, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });

    if (!response.ok) return {};
    const data = (await response.json()) as {
      username?: string;
      is_user_follow_business?: boolean;
    };

    return {
      username: data.username,
      isFollowing:
        typeof data.is_user_follow_business === 'boolean'
          ? data.is_user_follow_business
          : undefined,
    };
  } catch {
    return {};
  }
}

export interface TokenHealthInfo {
  status: 'valid' | 'expiring_soon' | 'expired' | 'unconfigured' | 'unknown';
  username?: string;
  expiresAt?: string;
  daysRemaining?: number;
  neverExpires?: boolean;
}

export async function inspectTokenHealth(): Promise<TokenHealthInfo> {
  const token = getAccessToken();
  if (!token) {
    return { status: 'unconfigured' };
  }

  const isInstagramHost = token.startsWith('IGAA');
  let username: string | undefined;
  let expiresAtEpoch: number | undefined;
  let isValid = true;

  try {
    const fields = isInstagramHost ? 'id,username' : 'id,name';
    const meRes = await fetch(`${getGraphBaseUrl()}/me?fields=${fields}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });

    if (meRes.ok) {
      const meData = (await meRes.json()) as { username?: string; name?: string };
      username = meData.username || meData.name;
    } else if (meRes.status === 400 || meRes.status === 401) {
      isValid = false;
    }
  } catch {
    // Abaikan error jaringan sementara
  }

  try {
    const debugUrl = `https://graph.facebook.com/${env.META_GRAPH_VERSION}/debug_token?input_token=${encodeURIComponent(
      token
    )}&access_token=${encodeURIComponent(token)}`;

    const debugRes = await fetch(debugUrl, {
      cache: 'no-store',
    });

    if (debugRes.ok) {
      const debugJson = (await debugRes.json()) as {
        data?: {
          is_valid?: boolean;
          expires_at?: number;
          data_access_expires_at?: number;
        };
      };

      if (debugJson.data) {
        if (debugJson.data.is_valid === false) {
          isValid = false;
        }
        const rawExp =
          debugJson.data.expires_at || debugJson.data.data_access_expires_at;
        if (typeof rawExp === 'number' && rawExp > 0) {
          expiresAtEpoch = rawExp;
        } else if (debugJson.data.expires_at === 0) {
          return {
            status: isValid ? 'valid' : 'expired',
            username,
            neverExpires: true,
          };
        }
      }
    }
  } catch {
    // Abaikan jika token berupa Page Token / IGAA
  }

  if (!isValid) {
    return { status: 'expired', username };
  }

  if (expiresAtEpoch) {
    const nowSec = Math.floor(Date.now() / 1000);
    const diffSec = expiresAtEpoch - nowSec;
    const daysRemaining = Math.max(0, Math.ceil(diffSec / 86400));
    const expiresAt = new Date(expiresAtEpoch * 1000).toISOString();

    if (diffSec <= 0) {
      return { status: 'expired', username, expiresAt, daysRemaining: 0 };
    }

    return {
      status: daysRemaining <= 7 ? 'expiring_soon' : 'valid',
      username,
      expiresAt,
      daysRemaining,
    };
  }

  return {
    status: username ? 'valid' : 'unknown',
    username,
  };
}

export interface InstagramMediaItem {
  id: string;
  caption?: string;
  media_type?: string;
  permalink?: string;
  timestamp?: string;
}

export async function fetchRecentInstagramMedia(): Promise<{
  ok: boolean;
  items: InstagramMediaItem[];
  error?: string;
}> {
  const token = getAccessToken();
  if (!token) {
    return {
      ok: false,
      items: [],
      error: 'INSTAGRAM_ACCESS_TOKEN belum diatur.',
    };
  }

  const endpoint = `${getGraphBaseUrl()}/me/media?fields=id,caption,media_type,permalink,timestamp&limit=15`;

  try {
    const response = await fetch(endpoint, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });

    const data = await response.json();
    if (!response.ok) {
      const msg =
        data?.error?.message || 'Gagal mengambil daftar media dari Meta API.';
      return { ok: false, items: [], error: msg };
    }

    return {
      ok: true,
      items: Array.isArray(data.data) ? data.data : [],
    };
  } catch (error) {
    return {
      ok: false,
      items: [],
      error: error instanceof Error ? error.message : 'Network error',
    };
  }
}
