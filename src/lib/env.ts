function sanitizeEnv(value: string | undefined): string {
  return (value ?? '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/^Bearer\s+/i, '')
    .trim();
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(sanitizeEnv(value), 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export const env = {
  WEBHOOK_VERIFY_TOKEN: sanitizeEnv(process.env.WEBHOOK_VERIFY_TOKEN),
  INSTAGRAM_APP_SECRET: sanitizeEnv(process.env.INSTAGRAM_APP_SECRET),
  INSTAGRAM_ACCESS_TOKEN: sanitizeEnv(process.env.INSTAGRAM_ACCESS_TOKEN),
  META_GRAPH_VERSION: sanitizeEnv(process.env.META_GRAPH_VERSION) || 'v27.0',
  ADMIN_PASSWORD: sanitizeEnv(process.env.ADMIN_PASSWORD),
  UPSTASH_REDIS_REST_URL: sanitizeEnv(process.env.UPSTASH_REDIS_REST_URL),
  UPSTASH_REDIS_REST_TOKEN: sanitizeEnv(process.env.UPSTASH_REDIS_REST_TOKEN),
  HUMAN_DELAY_ENABLED: sanitizeEnv(process.env.HUMAN_DELAY_ENABLED) !== 'false',
  HUMAN_DELAY_MIN_MS: parsePositiveInt(process.env.HUMAN_DELAY_MIN_MS, 2000),
  HUMAN_DELAY_MAX_MS: parsePositiveInt(process.env.HUMAN_DELAY_MAX_MS, 5000),
} as const;

export function isUpstashEnabled(): boolean {
  return Boolean(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN);
}

export interface EnvValidationResult {
  valid: boolean;
  warnings: string[];
}

export function validateEnv(): EnvValidationResult {
  const warnings: string[] = [];

  if (!env.WEBHOOK_VERIFY_TOKEN) {
    warnings.push('WEBHOOK_VERIFY_TOKEN belum diisi.');
  }

  if (!env.INSTAGRAM_APP_SECRET) {
    warnings.push('INSTAGRAM_APP_SECRET belum diisi.');
  } else if (env.INSTAGRAM_APP_SECRET.length !== 32) {
    warnings.push(
      `INSTAGRAM_APP_SECRET harus 32 karakter (saat ini: ${env.INSTAGRAM_APP_SECRET.length} karakter).`
    );
  }

  if (!env.INSTAGRAM_ACCESS_TOKEN) {
    warnings.push('INSTAGRAM_ACCESS_TOKEN belum diisi.');
  } else if (
    !env.INSTAGRAM_ACCESS_TOKEN.startsWith('EAA') &&
    !env.INSTAGRAM_ACCESS_TOKEN.startsWith('IGAA')
  ) {
    warnings.push('INSTAGRAM_ACCESS_TOKEN umumnya diawali dengan EAA atau IGAA.');
  }

  return {
    valid: warnings.length === 0,
    warnings,
  };
}
