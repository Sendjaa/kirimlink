import { getRules } from './rules-store';
import { resolveSpintax } from './spintax';
import {
  matchRuleFromList,
  formatMessageTemplate as baseFormatMessageTemplate,
  pickRandomPublicReply as basePickRandomPublicReply,
  type AutomationRuleItem,
  type TriggerType,
} from './rule-types';

export async function matchAutomationRule(params: {
  triggerType: TriggerType;
  text?: string;
  mediaId?: string;
}): Promise<AutomationRuleItem | null> {
  const rules = await getRules();
  return matchRuleFromList(rules, params);
}

export function formatMessageTemplate(
  template: string,
  context: {
    username?: string;
    comment?: string;
  }
): string {
  const expandedTemplate = resolveSpintax(template);
  const safeContext = {
    username: context.username ? resolveSpintax(context.username) : context.username,
    comment: context.comment ? resolveSpintax(context.comment) : context.comment,
  };
  return baseFormatMessageTemplate(expandedTemplate, safeContext);
}

export function pickRandomPublicReply(
  replies: string[] | undefined
): string | undefined {
  const picked = basePickRandomPublicReply(replies);
  if (typeof picked !== 'string') return undefined;
  return resolveSpintax(picked);
}
