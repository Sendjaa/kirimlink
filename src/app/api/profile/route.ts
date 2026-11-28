import { NextRequest, NextResponse } from 'next/server';
import { isDashboardAuthenticated } from '@/lib/auth';
import {
  getMessagingProfile,
  saveMessagingProfile,
} from '@/lib/engine/profile-store';
import { syncInstagramMessengerProfile } from '@/lib/meta/client';
import type { MessagingProfileConfig } from '@/lib/engine/rule-types';

export async function GET() {
  if (!(await isDashboardAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const profile = await getMessagingProfile();
  return NextResponse.json({ profile });
}

export async function PUT(request: NextRequest) {
  if (!(await isDashboardAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const incoming = body?.profile as MessagingProfileConfig | undefined;
    const shouldSyncMeta = Boolean(body?.syncToMeta);

    if (!incoming) {
      return NextResponse.json(
        { error: 'Payload profile tidak valid.' },
        { status: 400 }
      );
    }

    let saved = await saveMessagingProfile(incoming);
    let syncWarning: string | undefined;

    if (shouldSyncMeta) {
      const syncResult = await syncInstagramMessengerProfile(saved);
      if (syncResult.ok) {
        saved = await saveMessagingProfile({
          ...saved,
          lastSyncedAt: new Date().toISOString(),
        });
      } else {
        syncWarning = syncResult.error;
      }
    }

    return NextResponse.json({
      ok: true,
      profile: saved,
      synced: shouldSyncMeta && !syncWarning,
      syncWarning,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Gagal menyimpan Ice Breakers & Persistent Menu.',
      },
      { status: 500 }
    );
  }
}
