import { NextResponse } from 'next/server';
import { env, isUpstashEnabled, validateEnv } from '@/lib/env';
import { getRules } from '@/lib/engine/rules-store';
import { inspectTokenHealth } from '@/lib/meta/client';

export async function GET() {
  const validation = validateEnv();
  const [rules, tokenHealth] = await Promise.all([
    getRules(),
    inspectTokenHealth(),
  ]);
  const activeRules = rules.filter((r) => r.enabled).length;

  const tokenType = env.INSTAGRAM_ACCESS_TOKEN.startsWith('IGAA')
    ? 'IGAA (Instagram Login)'
    : env.INSTAGRAM_ACCESS_TOKEN.startsWith('EAA')
      ? 'EAA (Unified / Facebook Login)'
      : 'unconfigured';

  return NextResponse.json(
    {
      service: 'kirimlink',
      status: validation.valid ? 'healthy' : 'degraded',
      storageDriver: isUpstashEnabled() ? 'upstash-redis' : 'local-json',
      graphVersion: env.META_GRAPH_VERSION,
      tokenType,
      tokenHealth,
      humanDelay: env.HUMAN_DELAY_ENABLED
        ? `${env.HUMAN_DELAY_MIN_MS}-${env.HUMAN_DELAY_MAX_MS}ms`
        : 'disabled',
      activeRules,
      totalRules: rules.length,
      warnings: validation.warnings,
      timestamp: new Date().toISOString(),
    },
    { status: validation.valid ? 200 : 503 }
  );
}
