import { NextResponse } from 'next/server';
import { isDashboardAuthenticated } from '@/lib/auth';
import { fetchRecentInstagramMedia } from '@/lib/meta/client';

export async function GET() {
  if (!(await isDashboardAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const result = await fetchRecentInstagramMedia();
  if (!result.ok) {
    return NextResponse.json({ error: result.error, items: [] }, { status: 400 });
  }

  return NextResponse.json({ items: result.items });
}
