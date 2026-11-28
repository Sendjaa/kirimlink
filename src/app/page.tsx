import DashboardClient from '@/components/DashboardClient';
import LoginForm from '@/components/LoginForm';
import { isAuthEnabled, isDashboardAuthenticated } from '@/lib/auth';
import { env, isUpstashEnabled, validateEnv } from '@/lib/env';
import { getActivityLogs } from '@/lib/engine/logs-store';
import { getMessagingProfile } from '@/lib/engine/profile-store';
import { getRules } from '@/lib/engine/rules-store';
import { inspectTokenHealth } from '@/lib/meta/client';

export default async function HomePage() {
  const authEnabled = isAuthEnabled();
  const authenticated = await isDashboardAuthenticated();

  if (!authenticated) {
    return <LoginForm />;
  }

  const validation = validateEnv();
  const [initialRules, initialLogs, initialProfile, tokenHealth] =
    await Promise.all([
      getRules(),
      getActivityLogs(),
      getMessagingProfile(),
      inspectTokenHealth(),
    ]);

  const tokenType = env.INSTAGRAM_ACCESS_TOKEN.startsWith('IGAA')
    ? 'IGAA (Instagram Login)'
    : env.INSTAGRAM_ACCESS_TOKEN.startsWith('EAA')
      ? 'EAA (Unified / Facebook Login)'
      : 'Belum dikonfigurasi';

  return (
    <DashboardClient
      healthy={validation.valid}
      graphVersion={env.META_GRAPH_VERSION}
      tokenType={tokenType}
      tokenHealth={tokenHealth}
      storageDriver={isUpstashEnabled() ? 'Upstash Redis' : 'Local JSON'}
      humanDelaySummary={
        env.HUMAN_DELAY_ENABLED
          ? `${(env.HUMAN_DELAY_MIN_MS / 1000).toFixed(1)}–${(
              env.HUMAN_DELAY_MAX_MS / 1000
            ).toFixed(1)} dtk`
          : 'Nonaktif'
      }
      warnings={validation.warnings}
      authEnabled={authEnabled}
      checks={{
        verifyToken: Boolean(env.WEBHOOK_VERIFY_TOKEN),
        appSecret: env.INSTAGRAM_APP_SECRET.length === 32,
        accessToken: Boolean(env.INSTAGRAM_ACCESS_TOKEN),
      }}
      initialRules={initialRules}
      initialLogs={initialLogs}
      initialProfile={initialProfile}
    />
  );
}
