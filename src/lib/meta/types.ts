export interface InstagramCommentValue {
  id: string;
  text?: string;
  from?: {
    id: string;
    username?: string;
  };
  media?: {
    id: string;
    media_product_type?: string;
  };
}

export interface InstagramMessagingAttachment {
  type: string;
  payload?: {
    url?: string;
  };
}

export interface InstagramMessagingEvent {
  sender?: { id: string };
  recipient?: { id: string };
  timestamp?: number | string;
  message?: {
    mid?: string;
    text?: string;
    is_echo?: boolean;
    quick_reply?: {
      payload?: string;
    };
    attachments?: InstagramMessagingAttachment[];
  };
  postback?: {
    mid?: string;
    title?: string;
    payload?: string;
  };
}

export interface InstagramWebhookChange {
  field: string;
  value: InstagramCommentValue & InstagramMessagingEvent;
}

export interface InstagramWebhookEntry {
  id: string;
  time?: number;
  changes?: InstagramWebhookChange[];
  messaging?: InstagramMessagingEvent[];
}

export interface InstagramWebhookPayload {
  object: string;
  entry?: InstagramWebhookEntry[];
}

export function isInstagramWebhookPayload(
  payload: unknown
): payload is InstagramWebhookPayload {
  return (
    typeof payload === 'object' &&
    payload !== null &&
    'object' in payload &&
    (payload as { object: unknown }).object === 'instagram'
  );
}
