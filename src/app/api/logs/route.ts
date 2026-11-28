import { NextRequest, NextResponse } from 'next/server';
import { isDashboardAuthenticated } from '@/lib/auth';
import { clearActivityLogs, getActivityLogs } from '@/lib/engine/logs-store';

export async function GET(request: NextRequest) {
  if (!(await isDashboardAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const accountId = searchParams.get('accountId') || undefined;
  const logs = await getActivityLogs(accountId);
  return NextResponse.json({ logs });
}

export async function DELETE(request: NextRequest) {
  if (!(await isDashboardAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const accountId = searchParams.get('accountId') || undefined;
  await clearActivityLogs(accountId);
  return NextResponse.json({ ok: true });
}
