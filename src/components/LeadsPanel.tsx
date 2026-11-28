'use client';

import { useCallback, useEffect, useState } from 'react';
import type { CapturedLeadItem } from '@/lib/engine/leads-store';

interface LeadsPanelProps {
  accountId: string;
}

interface LeadsStats {
  total: number;
  withEmail: number;
  withWhatsapp: number;
}

export default function LeadsPanel({ accountId }: LeadsPanelProps) {
  const [leads, setLeads] = useState<CapturedLeadItem[]>([]);
  const [stats, setStats] = useState<LeadsStats>({
    total: 0,
    withEmail: 0,
    withWhatsapp: 0,
  });
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const safeAccount = accountId?.trim() || 'default';

  const fetchLeads = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const params = new URLSearchParams({
        accountId: safeAccount,
      });
      if (query.trim()) {
        params.set('q', query.trim());
      }
      const res = await fetch(`/api/leads?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memuat daftar prospek.');
      }
      setLeads(Array.isArray(data.leads) ? data.leads : []);
      if (data.stats) {
        setStats(data.stats);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memuat data leads.'
      );
    } finally {
      setLoading(false);
    }
  }, [safeAccount, query]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchLeads();
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchLeads]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Abaikan jika browser menolak akses clipboard
    }
  };

  const handleDeleteOne = async (leadId: string) => {
    const params = new URLSearchParams({
      accountId: safeAccount,
      id: leadId,
    });
    const res = await fetch(`/api/leads?${params.toString()}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      void fetchLeads();
    }
  };

  const handleClearAll = async () => {
    const params = new URLSearchParams({ accountId: safeAccount });
    const res = await fetch(`/api/leads?${params.toString()}`, {
      method: 'DELETE',
    });
    setConfirmClearAll(false);
    if (res.ok) {
      void fetchLeads();
    }
  };

  const csvDownloadHref = `/api/leads?accountId=${encodeURIComponent(safeAccount)}&format=csv${
    query.trim() ? `&q=${encodeURIComponent(query.trim())}` : ''
  }`;

  return (
    <div className="space-y-5 p-5 text-xs text-[#262626] sm:p-6">
      {/* Header & Aksi Utama */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EFEFEF] pb-4">
        <div>
          <h3 className="text-sm font-bold text-[#262626]">
            Prospek Masuk (Email &amp; WhatsApp)
          </h3>
          <p className="mt-0.5 text-[11px] leading-relaxed text-[#737373]">
            Otomatis menangkap nomor WhatsApp atau email yang dikirim pengikut
            lewat DM pada akun{' '}
            <span className="rounded bg-[#EFEFEF] px-1.5 py-0.5 font-mono font-semibold text-[#262626]">
              {safeAccount}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchLeads()}
            disabled={loading}
            className="h-8 rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] px-3 font-semibold text-[#262626] transition hover:bg-[#EFEFEF] disabled:opacity-50"
          >
            {loading ? 'Memuat...' : 'Segarkan'}
          </button>

          <a
            href={csvDownloadHref}
            className="inline-flex h-8 items-center rounded-lg bg-[#0095F6] px-3.5 font-semibold text-white transition hover:bg-[#1877F2]"
          >
            Unduh CSV
          </a>

          {leads.length > 0 && !confirmClearAll && (
            <button
              type="button"
              onClick={() => setConfirmClearAll(true)}
              className="h-8 rounded-lg px-3 font-semibold text-[#ED4956] transition hover:bg-[#ED4956]/10"
            >
              Kosongkan
            </button>
          )}
        </div>
      </div>

      {/* Konfirmasi Hapus Semua Inline */}
      {confirmClearAll && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#ED4956]/30 bg-[#ED4956]/10 px-4 py-3 text-xs">
          <span className="font-medium text-[#262626]">
            Hapus seluruh data prospek (Email &amp; WhatsApp) pada akun ini?
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmClearAll(false)}
              className="h-7 rounded-lg border border-[#DBDBDB] bg-white px-3 font-semibold text-[#262626] hover:bg-[#FAFAFA]"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => void handleClearAll()}
              className="h-7 rounded-lg bg-[#ED4956] px-3 font-semibold text-white hover:opacity-90"
            >
              Ya, Hapus Semua
            </button>
          </div>
        </div>
      )}

      {/* Ringkasan Statistik */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl border border-[#DBDBDB] bg-[#FAFAFA] p-3.5">
          <div className="text-[11px] font-medium text-[#737373]">
            Total Prospek
          </div>
          <div className="mt-1 text-lg font-bold tracking-tight text-[#262626]">
            {stats.total}
          </div>
        </div>
        <div className="rounded-xl border border-[#DBDBDB] bg-[#FAFAFA] p-3.5">
          <div className="text-[11px] font-medium text-[#737373]">
            Nomor WhatsApp
          </div>
          <div className="mt-1 text-lg font-bold tracking-tight text-emerald-600">
            {stats.withWhatsapp}
          </div>
        </div>
        <div className="rounded-xl border border-[#DBDBDB] bg-[#FAFAFA] p-3.5">
          <div className="text-[11px] font-medium text-[#737373]">
            Alamat Email
          </div>
          <div className="mt-1 text-lg font-bold tracking-tight text-[#0095F6]">
            {stats.withEmail}
          </div>
        </div>
      </div>

      {/* Kolom Pencarian ala Instagram Search */}
      <div className="relative">
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#737373"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari @username, email, nomor WhatsApp, atau pesan..."
          className="h-9 w-full rounded-xl border border-[#DBDBDB] bg-[#EFEFEF]/60 pr-8 pl-9 text-xs text-[#262626] placeholder:text-[#737373] transition focus:border-[#A8A8A8] focus:bg-white focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Hapus pencarian"
            className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full bg-[#DBDBDB] px-1.5 py-0.5 text-[10px] font-bold text-[#262626] hover:bg-[#A8A8A8] hover:text-white"
          >
            ✕
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-[#ED4956]/30 bg-[#ED4956]/10 px-3.5 py-2.5 font-medium text-[#ED4956]">
          {errorMsg}
        </div>
      )}

      {/* Daftar Prospek */}
      {leads.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#DBDBDB] bg-[#FAFAFA] px-6 py-12 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#262626] shadow-2xs ring-1 ring-[#DBDBDB]">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          </div>
          <p className="mt-3 text-sm font-bold text-[#262626]">
            Belum ada prospek tercatat
          </p>
          <p className="mt-1 max-w-sm text-[11px] leading-relaxed text-[#737373]">
            Saat pengguna mengirim email atau nomor WA (contoh:{' '}
            <span className="font-mono text-[#262626]">08123456789</span> atau{' '}
            <span className="font-mono text-[#262626]">nama@email.com</span>)
            melalui DM, kontaknya otomatis muncul di sini.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#EFEFEF] overflow-hidden rounded-xl border border-[#DBDBDB] bg-white">
          {leads.map((lead) => {
            const cleanUsername = lead.username.replace(/^@/, '');
            return (
              <div
                key={lead.id}
                className="flex flex-col gap-3 p-4 transition hover:bg-[#FAFAFA] sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  {/* Avatar Inisial ala IG */}
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] p-[1.5px]">
                    <div className="flex h-full w-full items-center justify-center rounded-full bg-white font-mono text-[11px] font-bold text-[#262626]">
                      {cleanUsername.slice(0, 2).toUpperCase()}
                    </div>
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[#262626]">
                        @{cleanUsername}
                      </span>
                      {lead.sourceRuleName && (
                        <span className="rounded-md bg-[#EFEFEF] px-2 py-0.5 text-[10px] font-semibold text-[#262626]">
                          {lead.sourceRuleName}
                        </span>
                      )}
                      <span className="text-[10px] text-[#737373]">
                        {new Date(lead.updatedAt).toLocaleString('id-ID', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {lead.whatsapp && (
                        <a
                          href={`https://wa.me/${lead.whatsapp}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100"
                        >
                          WA: +{lead.whatsapp} ↗
                        </a>
                      )}
                      {lead.email && (
                        <button
                          type="button"
                          onClick={() => void handleCopy(lead.id, lead.email!)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#0095F6]/25 bg-[#0095F6]/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#0095F6] transition hover:bg-[#0095F6]/15"
                          title="Klik untuk menyalin email"
                        >
                          {lead.email}
                          <span className="text-[10px]">
                            {copiedId === lead.id ? '✓ Tersalin' : '· Salin'}
                          </span>
                        </button>
                      )}
                    </div>

                    <p className="truncate text-[11px] text-[#737373]">
                      &ldquo;{lead.lastMessage}&rdquo;
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center justify-end gap-2 sm:pl-2">
                  {lead.whatsapp && (
                    <a
                      href={`https://wa.me/${lead.whatsapp}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-8 items-center rounded-lg bg-[#0095F6] px-3 text-[11px] font-semibold text-white transition hover:bg-[#1877F2]"
                    >
                      Chat WA
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDeleteOne(lead.id)}
                    className="h-8 rounded-lg border border-[#DBDBDB] bg-white px-2.5 text-[11px] font-semibold text-[#737373] transition hover:border-[#ED4956]/30 hover:bg-[#ED4956]/10 hover:text-[#ED4956]"
                    title="Hapus prospek"
                  >
                    Hapus
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}