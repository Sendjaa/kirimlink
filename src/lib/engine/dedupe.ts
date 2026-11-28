import { kvClaimDedupe } from '@/lib/storage/kv';

export async function claimEventOnce(eventId: string): Promise<boolean> {
  return kvClaimDedupe(eventId);
}
