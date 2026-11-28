import { NextRequest, NextResponse } from 'next/server';
import {
  getCapturedLeads,
  deleteCapturedLead,
  buildLeadsCsv,
} from '@/lib/engine/leads-store';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const accountId = searchParams.get('accountId') || 'default';
  const format = (searchParams.get('format') || 'json').toLowerCase();
  const query = (searchParams.get('q') || '').trim().toLowerCase();

  let leads = await getCapturedLeads(accountId);

  if (query) {
    leads = leads.filter(
      (item) =>
        item.username.toLowerCase().includes(query) ||
        (item.email && item.email.toLowerCase().includes(query)) ||
        (item.whatsapp && item.whatsapp.includes(query)) ||
        item.lastMessage.toLowerCase().includes(query)
    );
  }

  if (format === 'csv') {
    const csv = buildLeadsCsv(leads);
    const safeAcc = accountId.replace(/[^a-zA-Z0-9_-]/g, '_') || 'default';
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="kirimlink-leads-${safeAcc}.csv"`,
      },
    });
  }

  const withEmail = leads.filter((l) => Boolean(l.email)).length;
  const withWhatsapp = leads.filter((l) => Boolean(l.whatsapp)).length;

  return NextResponse.json({
    ok: true,
    accountId,
    stats: {
      total: leads.length,
      withEmail,
      withWhatsapp,
    },
    leads,
  });
}

export async function DELETE(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const accountId = searchParams.get('accountId') || 'default';
  const leadId = searchParams.get('id') || undefined;

  const remaining = await deleteCapturedLead({ accountId, leadId });
  return NextResponse.json({
    ok: true,
    accountId,
    remaining,
  });
}
