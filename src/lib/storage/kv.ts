import fs from 'node:fs/promises';
import path from 'node:path';
import { env, isUpstashEnabled } from '@/lib/env';

const DATA_DIR = path.join(process.cwd(), 'data');

async function upstashCommand<T = unknown>(
  command: (string | number)[]
): Promise<T | null> {
  if (!isUpstashEnabled()) return null;

  try {
    const response = await fetch(env.UPSTASH_REDIS_REST_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.UPSTASH_REDIS_REST_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(command),
      cache: 'no-store',
    });

    if (!response.ok) return null;
    const data = (await response.json()) as { result?: T };
    return data.result ?? null;
  } catch {
    return null;
  }
}

export async function kvGetJson<T>(
  redisKey: string,
  localFilename: string
): Promise<T | null> {
  if (isUpstashEnabled()) {
    const raw = await upstashCommand<string>(['GET', redisKey]);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  try {
    const filePath = path.join(DATA_DIR, localFilename);
    const raw = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function kvSetJson<T>(
  redisKey: string,
  localFilename: string,
  value: T
): Promise<void> {
  const serialized = JSON.stringify(value, null, 2);

  if (isUpstashEnabled()) {
    await upstashCommand(['SET', redisKey, serialized]);
    return;
  }

  await fs.mkdir(DATA_DIR, { recursive: true });
  const filePath = path.join(DATA_DIR, localFilename);
  await fs.writeFile(filePath, serialized, 'utf-8');
}

const memoryDedupe = new Map<string, number>();
const DEDUPE_TTL_SECONDS = 60 * 60 * 24; // 24 jam

export async function kvClaimDedupe(eventId: string): Promise<boolean> {
  if (!eventId) return false;

  if (isUpstashEnabled()) {
    // SET key "1" NX EX 86400 -> mengembalikan "OK" jika belum pernah diproses
    const result = await upstashCommand<string>([
      'SET',
      `kirimlink:dedupe:${eventId}`,
      '1',
      'NX',
      'EX',
      DEDUPE_TTL_SECONDS,
    ]);
    return result === 'OK';
  }

  const now = Date.now();
  for (const [key, expiresAt] of memoryDedupe.entries()) {
    if (expiresAt <= now) memoryDedupe.delete(key);
  }

  if (memoryDedupe.has(eventId)) {
    return false;
  }

  memoryDedupe.set(eventId, now + DEDUPE_TTL_SECONDS * 1000);
  return true;
}
