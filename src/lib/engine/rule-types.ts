export type MatchMode = 'contains' | 'exact' | 'regex';
export type TriggerType = 'comment' | 'live_comment' | 'dm' | 'story_mention';
export type DmMessageFormat = 'text' | 'cta' | 'carousel';

export interface CarouselCardItem {
  id: string;
  title: string;
  subtitle?: string;
  imageUrl?: string;
  buttonLabel?: string;
  buttonUrl?: string;
}

export interface QuickReplyItem {
  id: string;
  title: string;
  replyText: string;
}

export interface AutomationRuleItem {
  id: string;
  name: string;
  triggerType: TriggerType;
  keywords: string[];
  matchMode: MatchMode;
  mediaId?: string;
  dmFormat?: DmMessageFormat;
  captureField?: 'email' | 'whatsapp';
  dmText: string;
  ctaLabel?: string;
  ctaUrl?: string;
  carouselCards?: CarouselCardItem[];
  quickReplies?: QuickReplyItem[];
  followGateEnabled?: boolean;
  followGateText?: string;
  followGateButtonLabel?: string;
  publicReplies: string[];
  enabled: boolean;
  triggerCount?: number;
}

export interface IceBreakerItem {
  id: string;
  question: string;
  replyText: string;
}

export interface PersistentMenuItem {
  id: string;
  type: 'web_url' | 'postback';
  title: string;
  url?: string;
  replyText?: string;
}

export interface MessagingProfileConfig {
  iceBreakers: IceBreakerItem[];
  persistentMenu: PersistentMenuItem[];
  lastSyncedAt?: string;
}

export function matchRuleFromList(
  rules: AutomationRuleItem[],
  params: {
    triggerType: TriggerType;
    text?: string;
    mediaId?: string;
  }
): AutomationRuleItem | null {
  const normalizedText = (params.text ?? '').trim();

  for (const rule of rules) {
    if (!rule.enabled) continue;

    const ruleTrigger: TriggerType = rule.triggerType ?? 'comment';
    if (ruleTrigger !== params.triggerType) continue;

    if (
      (ruleTrigger === 'comment' || ruleTrigger === 'live_comment') &&
      rule.mediaId &&
      rule.mediaId.trim() !== (params.mediaId ?? '').trim()
    ) {
      continue;
    }

    const activeKeywords = rule.keywords
      .map((k) => k.trim())
      .filter(Boolean);

    if (ruleTrigger === 'story_mention' && activeKeywords.length === 0) {
      return rule;
    }

    if (!normalizedText || activeKeywords.length === 0) continue;

    const isMatched = activeKeywords.some((keyword) => {
      if (rule.matchMode === 'exact') {
        return normalizedCommentMatch(normalizedText, keyword, 'exact');
      }
      if (rule.matchMode === 'regex') {
        return normalizedCommentMatch(normalizedText, keyword, 'regex');
      }
      return normalizedCommentMatch(normalizedText, keyword, 'contains');
    });

    if (isMatched) {
      return rule;
    }
  }

  return null;
}

function normalizedCommentMatch(
  text: string,
  keyword: string,
  mode: MatchMode
): boolean {
  if (mode === 'exact') {
    return text.toLowerCase() === keyword.toLowerCase();
  }
  if (mode === 'regex') {
    try {
      return new RegExp(keyword, 'i').test(text);
    } catch {
      return false;
    }
  }
  return text.toLowerCase().includes(keyword.toLowerCase());
}

export function formatMessageTemplate(
  template: string,
  context: { username?: string; comment?: string }
): string {
  const cleanUsername = context.username?.trim();
  const displayHandle = cleanUsername ? `@${cleanUsername}` : 'kak';
  const rawName = cleanUsername || 'kak';
  const commentText = context.comment?.trim() || '';

  return template
    .replace(/@\{username\}/gi, displayHandle)
    .replace(/\{username\}/gi, rawName)
    .replace(/\{comment\}/gi, commentText);
}

export function pickRandomPublicReply(replies?: string[]): string | null {
  if (!replies || replies.length === 0) return null;
  const validReplies = replies.map((r) => r.trim()).filter(Boolean);
  if (validReplies.length === 0) return null;

  const randomIndex = Math.floor(Math.random() * validReplies.length);
  return validReplies[randomIndex] ?? null;
}
