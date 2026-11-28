import { NextRequest, NextResponse } from 'next/server';
import { isDashboardAuthenticated } from '@/lib/auth';
import { getRules, saveRules } from '@/lib/engine/rules-store';
import type { AutomationRuleItem } from '@/lib/engine/rule-types';

export async function GET() {
  if (!(await isDashboardAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const rules = await getRules();
  return NextResponse.json({ rules });
}

export async function PUT(request: NextRequest) {
  if (!(await isDashboardAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    if (!body || !Array.isArray(body.rules)) {
      return NextResponse.json(
        { error: 'Payload harus berisi array rules.' },
        { status: 400 }
      );
    }

    const saved = await saveRules(body.rules as AutomationRuleItem[]);
    return NextResponse.json({ ok: true, rules: saved });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Gagal menyimpan aturan ke penyimpanan server.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
