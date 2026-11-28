import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { env } from '@/lib/env';

export const SESSION_COOKIE_NAME = 'kirimlink_session';

function createExpectedToken(password: string): string {
  return crypto
    .createHmac('sha256', password)
    .update('kirimlink-dashboard-session-v1')
    .digest('hex');
}

export function isAuthEnabled(): boolean {
  return env.ADMIN_PASSWORD.length > 0;
}

export function verifyAdminPassword(inputPassword: string): boolean {
  if (!isAuthEnabled()) return true;
  const inputBuf = Buffer.from(inputPassword.trim());
  const expectedBuf = Buffer.from(env.ADMIN_PASSWORD);
  if (inputBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(inputBuf, expectedBuf);
}

export function generateSessionCookieValue(): string {
  return createExpectedToken(env.ADMIN_PASSWORD);
}

export async function isDashboardAuthenticated(): Promise<boolean> {
  if (!isAuthEnabled()) return true;

  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return false;

  const expected = createExpectedToken(env.ADMIN_PASSWORD);
  const tokenBuf = Buffer.from(token);
  const expectedBuf = Buffer.from(expected);
  if (tokenBuf.length !== expectedBuf.length) return false;

  return crypto.timingSafeEqual(tokenBuf, expectedBuf);
}
