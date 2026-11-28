import { NextRequest, NextResponse, after } from 'next/server';
import { env, validateEnv } from '@/lib/env';
import { verifyMetaSignature } from '@/lib/meta/signature';
import {
  isInstagramWebhookPayload,
  type InstagramMessagingEvent,
  type InstagramWebhookPayload,
} from '@/lib/meta/types';
import {
  sendInstagramMessage,
  sendPrivateReplyDM,
  replyToPublicComment,
  inspectInstagramSender,
} from '@/lib/meta/client';
import { claimEventOnce } from '@/lib/engine/dedupe';
import {
  matchAutomationRule,
  formatMessageTemplate,
  pickRandomPublicReply,
} from '@/lib/engine/matcher';
import { resolveSpintax } from '@/lib/engine/spintax';
import { getRules, incrementRuleTriggerCount } from '@/lib/engine/rules-store';
import { listIgAccounts } from '@/lib/engine/accounts-store';
import { getMessagingProfile } from '@/lib/engine/profile-store';
import { appendActivityLog } from '@/lib/engine/logs-store';
import { extractLeadContacts, upsertCapturedLead } from '@/lib/engine/leads-store';
import { schedulePacedAction, consumeAccountRateLimit } from '@/lib/engine/rate-limiter';
import {
  DEFAULT_MODERATION_CONFIG,
  findBlockedKeyword,
  hideInstagramComment,
  canSendDefaultReply,
  markDefaultReplySent,
} from '@/lib/engine/moderation-and-fallback';
import {
  wrapTrackingUrl,
  dispatchExternalWebhook,
} from '@/lib/engine/link-tracker';
import type { AutomationRuleItem, CarouselCardItem } from '@/lib/engine/rule-types';

const startupCheck = validateEnv();
if (!startupCheck.valid) {
  console.warn('[KirimLink Env Warning]', startupCheck.warnings);
}

const FOLLOW_GATE_PREFIX = 'FOLLOW_GATE:';
const ICE_BREAKER_PREFIX = 'ICE_BREAKER:';
const MENU_ITEM_PREFIX = 'MENU_ITEM:';
const QUICK_REPLY_PREFIX = 'QUICK_REPLY:';

function getAppBaseUrl(requestUrl: string): string {
  const envUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL;
  if (envUrl && envUrl.trim()) {
    return envUrl.trim().replace(/\/+$/, '');
  }
  const parsed = new URL(requestUrl);
  return `${parsed.protocol}//${parsed.host}`;
}

async function buildTrackedCarousel(
  cards: CarouselCardItem[] | undefined,
  context: {
    baseUrl: string;
    username?: string;
    comment?: string;
    ruleId: string;
    ruleName: string;
  }
): Promise<CarouselCardItem[] | undefined> {
  if (!cards || cards.length === 0) return undefined;

  return Promise.all(
    cards.map(async (card) => {
      const trackedUrl = card.buttonUrl
        ? await wrapTrackingUrl({
            baseUrl: context.baseUrl,
            targetUrl: card.buttonUrl,
            ruleId: context.ruleId,
            ruleName: `${context.ruleName} - ${card.title}`,
          })
        : card.buttonUrl;

      return {
        ...card,
        title: formatMessageTemplate(card.title, {
          username: context.username,
          comment: context.comment,
        }),
        subtitle: card.subtitle
          ? formatMessageTemplate(card.subtitle, {
              username: context.username,
              comment: context.comment,
            })
          : undefined,
        buttonUrl: trackedUrl,
      };
    })
  );
}

function resolveFollowGateButtonTitle(
  rawLabel: string | undefined,
  fallback: string
): string {
  const chosen = (rawLabel?.trim() || fallback).trim();
  const expanded = resolveSpintax(chosen).trim() || fallback;
  return expanded.slice(0, 20);
}

function notifyExternal(payload: Record<string, unknown>) {
  const webhookUrl = process.env.EXTERNAL_WEBHOOK_URL;
  if (!webhookUrl?.trim()) return;
  void dispatchExternalWebhook(webhookUrl, payload);
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');

  if (mode === 'subscribe' && token === env.WEBHOOK_VERIFY_TOKEN) {
    console.log('[Webhook] Verifikasi Meta berhasil.');
    return new NextResponse(challenge, {
      status: 200,
      headers: { 'Content-Type': 'text/plain' },
    });
  }

  return NextResponse.json(
    { error: 'Token verifikasi tidak cocok' },
    { status: 403 }
  );
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get('x-hub-signature-256');
  const baseUrl = getAppBaseUrl(request.url);

  if (!verifyMetaSignature(rawBody, signature, env.INSTAGRAM_APP_SECRET)) {
    console.warn('[Webhook] Signature tidak valid!');
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  if (!isInstagramWebhookPayload(parsed)) {
    return NextResponse.json({ status: 'ignored' }, { status: 200 });
  }

  after(async () => {
    await processWebhookPayload(parsed, baseUrl);
  });

  return NextResponse.json({ status: 'ok' }, { status: 200 });
}

function formatApiError(err: unknown): string {
  if (!err) return 'Unknown error';
  if (typeof err === 'string') return err;
  if (typeof err === 'object' && 'error' in err) {
    const metaErr = (err as { error?: { message?: string; code?: number } }).error;
    if (metaErr?.message) {
      return metaErr.code
        ? `(${metaErr.code}) ${metaErr.message}`
        : metaErr.message;
    }
  }
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

function buildRuleQuickReplies(rule: AutomationRuleItem) {
  return (rule.quickReplies ?? [])
    .filter((q) => Boolean(q.title?.trim() && q.replyText?.trim()))
    .map((q) => ({
      title: q.title,
      payload: `${QUICK_REPLY_PREFIX}${rule.id}:${q.id}`,
    }));
}

async function resolveDashboardAccountId(rawEntryId: string): Promise<string> {
  try {
    const { accounts, activeAccountId } = await listIgAccounts();
    const exact = accounts.find((a) => a.id === rawEntryId || a.igAccountId === rawEntryId);
    if (exact) return exact.igAccountId || exact.id;
    if (activeAccountId) {
      const act = accounts.find((a) => a.id === activeAccountId);
      return act?.igAccountId || activeAccountId;
    }
    if (accounts.length > 0) return accounts[0].igAccountId || accounts[0].id;
  } catch {}
  return process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID || process.env.INSTAGRAM_ACCOUNT_ID || '1133640586218708';
}

async function processWebhookPayload(
  payload: InstagramWebhookPayload,
  baseUrl: string
) {
  if (payload.object !== 'instagram') return;

  for (const entry of payload.entry ?? []) {
    const igAccountId = await resolveDashboardAccountId(entry.id);

    for (const msgEvent of entry.messaging ?? []) {
      await handleMessagingEvent(igAccountId, msgEvent, baseUrl);
    }

    for (const change of entry.changes ?? []) {
      if (change.field === 'messages') {
        await handleMessagingEvent(igAccountId, change.value, baseUrl);
        continue;
      }

      if (change.field !== 'comments') continue;

      const comment = change.value;
      const commentId = comment.id;
      const commentText = comment.text ?? '';
      const commenterId = comment.from?.id;
      const commenterUsername = comment.from?.username;
      const mediaId = comment.media?.id;

      if (!commentId || commenterId === igAccountId) continue;

      const claimed = await claimEventOnce(`comment:${commentId}`);
      if (!claimed) continue;

      const actorLabel = commenterUsername ?? commenterId ?? 'unknown';

      const matchedBlockedKw = findBlockedKeyword(
        commentText,
        DEFAULT_MODERATION_CONFIG.blockedKeywords
      );

      if (DEFAULT_MODERATION_CONFIG.autoHideEnabled && matchedBlockedKw) {
        const hideRes = await hideInstagramComment({
          commentId,
          accessToken: env.INSTAGRAM_ACCESS_TOKEN,
          graphVersion: 'v27.0',
        });

        await appendActivityLog({
          eventType: 'moderation',
          username: actorLabel,
          eventId: commentId,
          commentText,
          ruleId: 'auto-hide',
          ruleName: `Auto-Hide (${matchedBlockedKw})`,
          status: hideRes.ok ? 'sent' : 'failed',
          dmSent: false,
          replySent: false,
          errorDetail: hideRes.ok ? undefined : formatApiError(hideRes.data),
        });

        notifyExternal({
          event: 'comment_auto_hidden',
          timestamp: new Date().toISOString(),
          igAccountId,
          commentId,
          commenterId,
          username: actorLabel,
          commentText,
          matchedKeyword: matchedBlockedKw,
          hidden: hideRes.ok,
        });
        continue;
      }

      const matchedRule = await matchAutomationRule({
        triggerType: 'comment',
        text: commentText,
        mediaId,
      });
      if (!matchedRule) continue;

      const isGate = Boolean(matchedRule.followGateEnabled);
      const dmFormat = matchedRule.dmFormat ?? 'text';

      const messageText = isGate
        ? formatMessageTemplate(
            matchedRule.followGateText ||
              'Halo @{username}! Pastikan kamu sudah follow akun ini dulu ya sebelum klaim link-nya 👇',
            { username: commenterUsername, comment: commentText }
          )
        : formatMessageTemplate(matchedRule.dmText, {
            username: commenterUsername,
            comment: commentText,
          });

      const formattedCarousel =
        !isGate && dmFormat === 'carousel'
          ? await buildTrackedCarousel(matchedRule.carouselCards, {
              baseUrl,
              username: commenterUsername,
              comment: commentText,
              ruleId: matchedRule.id,
              ruleName: matchedRule.name,
            })
          : undefined;

      const trackedCtaUrl =
        !isGate && dmFormat === 'cta' && matchedRule.ctaUrl
          ? await wrapTrackingUrl({
              baseUrl,
              targetUrl: matchedRule.ctaUrl,
              ruleId: matchedRule.id,
              ruleName: matchedRule.name,
            })
          : matchedRule.ctaUrl;

      const privateRateCheck = await consumeAccountRateLimit({
        accountId: igAccountId,
        recipientId: commenterId || commenterUsername,
        kind: 'private_reply',
      });

      const dmResult = !privateRateCheck.allowed
        ? {
            ok: false as const,
            error: privateRateCheck.reason || 'Rate limit akun/penerima tercapai.',
          }
        : await schedulePacedAction(
            () =>
              sendPrivateReplyDM({
                igAccountId,
                commentId,
                messageText,
        postback: isGate
          ? {
              title: resolveFollowGateButtonTitle(matchedRule.followGateButtonLabel, 'Sudah Follow ✅'),
              payload: `${FOLLOW_GATE_PREFIX}${matchedRule.id}`,
            }
          : undefined,
        carouselCards: formattedCarousel,
        cta:
          !isGate &&
          dmFormat === 'cta' &&
          matchedRule.ctaLabel &&
          trackedCtaUrl
            ? { title: matchedRule.ctaLabel, url: trackedCtaUrl }
            : undefined,
        quickReplies: !isGate ? buildRuleQuickReplies(matchedRule) : undefined,
              }),
            igAccountId
          );

      if (!dmResult.ok) {
        const errMsg = formatApiError(dmResult.error);
        console.error('[Auto-DM Gagal]', errMsg);
        await appendActivityLog({
          eventType: 'comment',
          username: actorLabel,
          eventId: commentId,
          commentText,
          ruleId: matchedRule.id,
          ruleName: matchedRule.name,
          status: 'failed',
          dmSent: false,
          replySent: false,
          errorDetail: errMsg,
        });
        continue;
      }

      if (!isGate) {
        await incrementRuleTriggerCount(matchedRule.id);
      }

      let replySent = false;
      let replyError: string | undefined;

      const rawPublicReply = pickRandomPublicReply(matchedRule.publicReplies);
      if (rawPublicReply) {
        const finalPublicReply = formatMessageTemplate(rawPublicReply, {
          username: commenterUsername,
          comment: commentText,
        });

        const publicRateCheck = await consumeAccountRateLimit({
          accountId: igAccountId,
          kind: 'public_reply',
        });

        const replyResult = !publicRateCheck.allowed
          ? {
              ok: false as const,
              error: publicRateCheck.reason || 'Rate limit balasan komentar tercapai.',
            }
          : await schedulePacedAction(
              () =>
                replyToPublicComment({
                  commentId,
                  replyText: finalPublicReply,
                }),
              igAccountId
            );

        if (replyResult.ok) {
          replySent = true;
        } else {
          replyError = formatApiError(replyResult.error);
          console.error('[Balas Komentar Gagal]', replyError);
        }
      }

      await appendActivityLog({
        eventType: 'comment',
        username: actorLabel,
        eventId: commentId,
        commentText,
        ruleId: matchedRule.id,
        ruleName: matchedRule.name,
        status: isGate
          ? 'gate_sent'
          : rawPublicReply && !replySent
            ? 'partial'
            : 'sent',
        dmSent: true,
        replySent,
        errorDetail: replyError,
      });

      notifyExternal({
        event: 'comment_triggered',
        timestamp: new Date().toISOString(),
        igAccountId,
        commentId,
        commenterId,
        username: actorLabel,
        commentText,
        ruleId: matchedRule.id,
        ruleName: matchedRule.name,
        dmSent: true,
        replySent,
      });
    }
  }
}

async function handleMessagingEvent(
  igAccountId: string,
  event: InstagramMessagingEvent,
  baseUrl: string
) {
  const senderId = event.sender?.id;
  if (!senderId || senderId === igAccountId) return;
  if (event.message?.is_echo) return;

  const postbackPayload = event.postback?.payload ?? '';

  // A. Handle Ice Breaker / Persistent Menu Postback
  if (
    postbackPayload.startsWith(ICE_BREAKER_PREFIX) ||
    postbackPayload.startsWith(MENU_ITEM_PREFIX)
  ) {
    const postbackId =
      event.postback?.mid ||
      `${senderId}:${postbackPayload}:${event.timestamp ?? ''}`;
    if (!(await claimEventOnce(`pb:${postbackId}`))) return;

    const profileConfig = await getMessagingProfile();
    const senderInfo = await inspectInstagramSender(senderId);
    const actorLabel = senderInfo.username ?? senderId;

    let replyTemplate = '';
    let labelName = event.postback?.title ?? 'Ice Breaker';

    if (postbackPayload.startsWith(ICE_BREAKER_PREFIX)) {
      const ibId = postbackPayload.slice(ICE_BREAKER_PREFIX.length).trim();
      const found = profileConfig.iceBreakers.find((i) => i.id === ibId);
      if (!found) return;
      replyTemplate = found.replyText;
      labelName = found.question;
    } else {
      const menuId = postbackPayload.slice(MENU_ITEM_PREFIX.length).trim();
      const found = profileConfig.persistentMenu.find((m) => m.id === menuId);
      if (!found || !found.replyText) return;
      replyTemplate = found.replyText;
      labelName = found.title;
    }

    const finalReply = formatMessageTemplate(replyTemplate, {
      username: senderInfo.username,
      comment: labelName,
    });

    const sendRes = await sendInstagramMessage({
      igAccountId,
      recipient: { id: senderId },
      messageText: finalReply,
    });

    await appendActivityLog({
      eventType: 'ice_breaker',
      username: actorLabel,
      eventId: postbackId,
      commentText: `[Menu / Ice Breaker] ${labelName}`,
      ruleId: postbackPayload,
      ruleName: labelName,
      status: sendRes.ok ? 'sent' : 'failed',
      dmSent: sendRes.ok,
      replySent: false,
      errorDetail: sendRes.ok ? undefined : formatApiError(sendRes.error),
    });
    return;
  }

  // B. Handle Postback Follow Gate ("Saya Sudah Follow")
  if (postbackPayload.startsWith(FOLLOW_GATE_PREFIX)) {
    const postbackId =
      event.postback?.mid ||
      `${senderId}:${postbackPayload}:${event.timestamp ?? ''}`;
    if (!(await claimEventOnce(`postback:${postbackId}`))) return;

    const ruleId = postbackPayload.slice(FOLLOW_GATE_PREFIX.length).trim();
    const rules = await getRules();
    const targetRule = rules.find((r) => r.id === ruleId);
    if (!targetRule) return;

    const profile = await inspectInstagramSender(senderId);
    const actorLabel = profile.username ?? senderId;

    if (profile.isFollowing === false) {
      await sendInstagramMessage({
        igAccountId,
        recipient: { id: senderId },
        messageText: formatMessageTemplate(
          'Sepertinya kamu belum follow akun ini nih 😅 Follow dulu ya, lalu klik tombol di bawah untuk buka link!',
          { username: profile.username }
        ),
        postback: {
          title:
            resolveFollowGateButtonTitle(targetRule.followGateButtonLabel, 'Cek Lagi ✅'),
          payload: `${FOLLOW_GATE_PREFIX}${targetRule.id}`,
        },
      });
      return;
    }

    const dmFormat = targetRule.dmFormat ?? 'text';
    const finalDmText = formatMessageTemplate(targetRule.dmText, {
      username: profile.username,
    });

    const formattedCarousel =
      dmFormat === 'carousel'
        ? await buildTrackedCarousel(targetRule.carouselCards, {
            baseUrl,
            username: profile.username,
            ruleId: targetRule.id,
            ruleName: targetRule.name,
          })
        : undefined;

    const trackedCtaUrl =
      dmFormat === 'cta' && targetRule.ctaUrl
        ? await wrapTrackingUrl({
            baseUrl,
            targetUrl: targetRule.ctaUrl,
            ruleId: targetRule.id,
            ruleName: targetRule.name,
          })
        : targetRule.ctaUrl;

    const unlockResult = await sendInstagramMessage({
      igAccountId,
      recipient: { id: senderId },
      messageText: finalDmText,
      carouselCards: formattedCarousel,
      cta:
        dmFormat === 'cta' && targetRule.ctaLabel && trackedCtaUrl
          ? { title: targetRule.ctaLabel, url: trackedCtaUrl }
          : undefined,
      quickReplies: buildRuleQuickReplies(targetRule),
    });

    if (unlockResult.ok) {
      await incrementRuleTriggerCount(targetRule.id);
    }

    await appendActivityLog({
      eventType: 'follow_gate',
      username: actorLabel,
      eventId: postbackId,
      commentText: `[Klik Tombol] ${event.postback?.title ?? 'Saya Sudah Follow'}`,
      ruleId: targetRule.id,
      ruleName: targetRule.name,
      status: unlockResult.ok ? 'sent' : 'failed',
      dmSent: unlockResult.ok,
      replySent: false,
      errorDetail: unlockResult.ok
        ? undefined
        : formatApiError(unlockResult.error),
    });
    return;
  }

  // C. Handle Quick Reply Tap
  const qrPayload = event.message?.quick_reply?.payload ?? '';
  if (qrPayload.startsWith(QUICK_REPLY_PREFIX)) {
    const mid =
      event.message?.mid || `${senderId}:${qrPayload}:${event.timestamp ?? ''}`;
    if (!(await claimEventOnce(`qr:${mid}`))) return;

    const rest = qrPayload.slice(QUICK_REPLY_PREFIX.length);
    const [ruleId, qrId] = rest.split(':');
    const rules = await getRules();
    const targetRule = rules.find((r) => r.id === ruleId);
    const targetQr = targetRule?.quickReplies?.find((q) => q.id === qrId);
    if (!targetRule || !targetQr) return;

    const profile = await inspectInstagramSender(senderId);
    const actorLabel = profile.username ?? senderId;

    const finalFollowUp = formatMessageTemplate(targetQr.replyText, {
      username: profile.username,
      comment: targetQr.title,
    });

    const sendRes = await sendInstagramMessage({
      igAccountId,
      recipient: { id: senderId },
      messageText: finalFollowUp,
    });

    await appendActivityLog({
      eventType: 'quick_reply',
      username: actorLabel,
      eventId: mid,
      commentText: `[Quick Reply] ${targetQr.title}`,
      ruleId: targetRule.id,
      ruleName: `${targetRule.name} › ${targetQr.title}`,
      status: sendRes.ok ? 'sent' : 'failed',
      dmSent: sendRes.ok,
      replySent: false,
      errorDetail: sendRes.ok ? undefined : formatApiError(sendRes.error),
    });
    return;
  }

  // D. Handle Incoming DM atau Story Mention
  if (!event.message) return;

  const messageId =
    event.message.mid || `${senderId}:${event.timestamp ?? Date.now()}`;
  if (!(await claimEventOnce(`msg:${messageId}`))) return;

  const isStoryMention = Boolean(
    event.message.attachments?.some((att) => att.type === 'story_mention')
  );
  const triggerType = isStoryMention ? 'story_mention' : 'dm';
  const incomingText = event.message.text ?? '';

  const matchedRule = await matchAutomationRule({
    triggerType,
    text: incomingText,
  });

  const extractedContacts =
    !isStoryMention && incomingText.trim()
      ? extractLeadContacts(incomingText)
      : {};
  const hasLeadContact = Boolean(
    extractedContacts.email || extractedContacts.whatsapp
  );

  if (hasLeadContact) {
    const leadSenderInfo = await inspectInstagramSender(senderId);
    const leadActorLabel = leadSenderInfo.username ?? senderId;

    const { lead, isNew } = await upsertCapturedLead({
      accountId: igAccountId,
      senderId,
      username: leadSenderInfo.username,
      email: extractedContacts.email,
      whatsapp: extractedContacts.whatsapp,
      whatsappDisplay: extractedContacts.whatsappDisplay,
      sourceRuleId: matchedRule?.id,
      sourceRuleName: matchedRule?.name,
      lastMessage: incomingText,
    });

    notifyExternal({
      event: 'lead_captured',
      isNew,
      accountId: igAccountId,
      lead,
      timestamp: new Date().toISOString(),
    });

    // Jika pesan berisi kontak dan tidak memicu rule lain, kirim konfirmasi ramah
    if (!matchedRule) {
      const capturedParts: string[] = [];
      if (extractedContacts.email) {
        capturedParts.push(`Email (${extractedContacts.email})`);
      }
      if (extractedContacts.whatsapp) {
        capturedParts.push(`WhatsApp (+${extractedContacts.whatsapp})`);
      }

      const confirmTemplate =
        process.env.LEAD_CAPTURE_CONFIRM_TEXT ||
        '{Terima kasih|Makasih banyak|Sip} @{username}! Data {captured} kamu sudah kami catat ya 🙌';

      const confirmMessage = formatMessageTemplate(
        confirmTemplate.replace('{captured}', capturedParts.join(' & ')),
        {
          username: leadSenderInfo.username,
          comment: incomingText,
        }
      );

      const leadRateCheck = await consumeAccountRateLimit({
        accountId: igAccountId,
        recipientId: senderId,
        kind: 'dm',
      });

      const confirmResult = !leadRateCheck.allowed
        ? {
            ok: false as const,
            error: leadRateCheck.reason || 'Rate limit DM tercapai.',
          }
        : await schedulePacedAction(
            () =>
              sendInstagramMessage({
                igAccountId,
                recipient: { id: senderId },
                messageText: confirmMessage,
              }),
            igAccountId
          );

      await appendActivityLog({
        eventType: 'dm',
        username: leadActorLabel,
        eventId: messageId,
        commentText: `[Lead Capture] ${capturedParts.join(', ')}`,
        ruleId: 'lead-capture',
        ruleName: isNew ? 'Lead Baru Tersimpan' : 'Lead Diperbarui',
        status: confirmResult.ok ? 'sent' : 'failed',
        dmSent: confirmResult.ok,
        replySent: false,
        errorDetail: confirmResult.ok
          ? undefined
          : formatApiError(confirmResult.error),
      });
      return;
    }
  }

  if (!matchedRule) {
    if (
      !isStoryMention &&
      DEFAULT_MODERATION_CONFIG.defaultReplyEnabled &&
      incomingText.trim()
    ) {
      const cooldown = await canSendDefaultReply(
        senderId,
        DEFAULT_MODERATION_CONFIG.cooldownHours
      );

      if (cooldown.allowed) {
        const senderInfo = await inspectInstagramSender(senderId);
        const actorLabel = senderInfo.username ?? senderId;
        const replyText = formatMessageTemplate(
          DEFAULT_MODERATION_CONFIG.defaultReplyText,
          { username: senderInfo.username, comment: incomingText }
        );

        const defaultSendRes = await sendInstagramMessage({
          igAccountId,
          recipient: { id: senderId },
          messageText: replyText,
        });

        if (defaultSendRes.ok) {
          await markDefaultReplySent(senderId);
        }

        await appendActivityLog({
          eventType: 'default_reply',
          username: actorLabel,
          eventId: messageId,
          commentText: incomingText,
          ruleId: 'default-reply',
          ruleName: 'Default Reply (24h Cooldown)',
          status: defaultSendRes.ok ? 'sent' : 'failed',
          dmSent: defaultSendRes.ok,
          replySent: false,
          errorDetail: defaultSendRes.ok
            ? undefined
            : formatApiError(defaultSendRes.error),
        });
      }
    }
    return;
  }

  const profile = await inspectInstagramSender(senderId);
  const actorLabel = profile.username ?? senderId;
  const isGate = Boolean(matchedRule.followGateEnabled);
  const dmFormat = matchedRule.dmFormat ?? 'text';

  const outboundText = isGate
    ? formatMessageTemplate(
        matchedRule.followGateText ||
          'Halo @{username}! Terima kasih sudah menghubungi kami. Follow dulu ya sebelum klaim link-nya 👇',
        { username: profile.username, comment: incomingText }
      )
    : formatMessageTemplate(matchedRule.dmText, {
        username: profile.username,
        comment: incomingText,
      });

  const formattedCarousel =
    !isGate && dmFormat === 'carousel'
      ? await buildTrackedCarousel(matchedRule.carouselCards, {
          baseUrl,
          username: profile.username,
          comment: incomingText,
          ruleId: matchedRule.id,
          ruleName: matchedRule.name,
        })
      : undefined;

  const trackedCtaUrl =
    !isGate && dmFormat === 'cta' && matchedRule.ctaUrl
      ? await wrapTrackingUrl({
          baseUrl,
          targetUrl: matchedRule.ctaUrl,
          ruleId: matchedRule.id,
          ruleName: matchedRule.name,
        })
      : matchedRule.ctaUrl;

  const dmRateCheck = await consumeAccountRateLimit({
    accountId: igAccountId,
    recipientId: senderId,
    kind: 'dm',
  });

  const sendResult = !dmRateCheck.allowed
    ? {
        ok: false as const,
        error: dmRateCheck.reason || 'Rate limit DM akun/penerima tercapai.',
      }
    : await schedulePacedAction(
        () =>
          sendInstagramMessage({
            igAccountId,
            recipient: { id: senderId },
            messageText: outboundText,
    postback: isGate
      ? {
          title: resolveFollowGateButtonTitle(matchedRule.followGateButtonLabel, 'Sudah Follow ✅'),
          payload: `${FOLLOW_GATE_PREFIX}${matchedRule.id}`,
        }
      : undefined,
    carouselCards: formattedCarousel,
    cta:
      !isGate &&
      dmFormat === 'cta' &&
      matchedRule.ctaLabel &&
      trackedCtaUrl
        ? { title: matchedRule.ctaLabel, url: trackedCtaUrl }
        : undefined,
    quickReplies: !isGate ? buildRuleQuickReplies(matchedRule) : undefined,
          }),
        igAccountId
      );

  if (sendResult.ok && !isGate) {
    await incrementRuleTriggerCount(matchedRule.id);
  }

  await appendActivityLog({
    eventType: triggerType,
    username: actorLabel,
    eventId: messageId,
    commentText:
      incomingText || (isStoryMention ? '[Story Mention]' : '[Media DM]'),
    ruleId: matchedRule.id,
    ruleName: matchedRule.name,
    status: !sendResult.ok ? 'failed' : isGate ? 'gate_sent' : 'sent',
    dmSent: sendResult.ok,
    replySent: false,
    errorDetail: sendResult.ok ? undefined : formatApiError(sendResult.error),
  });

  notifyExternal({
    event: `${triggerType}_triggered`,
    timestamp: new Date().toISOString(),
    igAccountId,
    senderId,
    username: actorLabel,
    text: incomingText,
    ruleId: matchedRule.id,
    ruleName: matchedRule.name,
    dmSent: sendResult.ok,
  });
}


