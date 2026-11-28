import { NextRequest, NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import { getActivityLogs } from '@/lib/engine/logs-store';
import { listTrackedLinks } from '@/lib/engine/link-tracker';

type CellValue = string | number;

function cleanText(val: unknown): string {
  if (val === null || val === undefined || val === '') return '-';
  const str = String(val).trim();
  if (!str) return '-';
  return /^[=+\-@]/.test(str) ? `'${str}` : str;
}

function cleanNumber(val: unknown): number {
  const num = Number(val);
  return Number.isFinite(num) ? num : 0;
}

function formatTanggalWIB(val?: string | null): string {
  if (!val) return '-';
  const date = new Date(val);
  if (Number.isNaN(date.getTime())) return cleanText(val);
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

function formatYaTidak(val: unknown): string {
  return val ? 'Ya' : 'Tidak';
}

function buildStructuredWorkbook(params: {
  title: string;
  sheetName: string;
  filename: string;
  headers: string[];
  rows: CellValue[][];
  numericColumns?: number[];
}) {
  const { title, sheetName, filename, headers, rows, numericColumns = [] } = params;

  const generatedAt = new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(new Date());

  // Struktur terpadu: Judul -> Waktu Cetak -> Baris Kosong -> Header Tabel -> Data
  const aoa: CellValue[][] = [
    [title],
    [`Dicetak pada: ${generatedAt} WIB`],
    [],
    headers,
    ...rows,
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(aoa);
  const headerRowIndex = 3; // baris ke-4 (0-based)
  const dataStartRowIndex = 4; // baris ke-5 (0-based)

  // Pastikan tipe sel konsisten (angka vs teks)
  for (let r = dataStartRowIndex; r < aoa.length; r++) {
    for (let c = 0; c < headers.length; c++) {
      const cellRef = XLSX.utils.encode_cell({ r, c });
      const cell = worksheet[cellRef];
      if (!cell) continue;

      if (numericColumns.includes(c)) {
        const numVal = cleanNumber(aoa[r][c]);
        cell.t = 'n';
        cell.v = numVal;
        cell.z = '#,##0';
      } else {
        const strVal = cleanText(aoa[r][c]);
        cell.t = 's';
        cell.v = strVal;
      }
    }
  }

  // Hitung lebar kolom berdasarkan judul & isi baris data saja (bukan baris judul laporan)
  worksheet['!cols'] = headers.map((headerText, colIdx) => {
    let maxLen = headerText.length;
    for (let r = dataStartRowIndex; r < aoa.length; r++) {
      const val = aoa[r]?.[colIdx];
      const len = String(val ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(Math.max(maxLen + 4, 14), 50) };
  });

  // Kunci baris header tabel agar tetap terlihat saat di-scroll
  worksheet['!freeze'] = { xSplit: 0, ySplit: dataStartRowIndex };

  // Atur auto-filter pada baris header tabel bila ada data
  if (rows.length > 0 && headers.length > 0) {
    const startRef = XLSX.utils.encode_cell({ r: headerRowIndex, c: 0 });
    const endRef = XLSX.utils.encode_cell({
      r: headerRowIndex + rows.length,
      c: headers.length - 1,
    });
    worksheet['!autofilter'] = { ref: `${startRef}:${endRef}` };
  }

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);

  const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const type = searchParams.get('type') === 'links' ? 'links' : 'logs';

  if (type === 'links') {
    const links = await listTrackedLinks();
    const headers = [
      'Kode Link',
      'Link Tujuan',
      'Nama Aturan',
      'Total Klik',
      'Dibuat Pada (WIB)',
      'Terakhir Diklik (WIB)',
      'ID Aturan',
    ];

    const rows: CellValue[][] = links.map((item) => [
      cleanText(item.slug),
      cleanText(item.targetUrl),
      cleanText(item.ruleName),
      cleanNumber(item.clicks),
      formatTanggalWIB(item.createdAt),
      formatTanggalWIB(item.lastClickedAt),
      cleanText(item.ruleId),
    ]);

    return buildStructuredWorkbook({
      title: 'LAPORAN STATISTIK LINK — KIRIMLINK',
      sheetName: 'Laporan Link',
      filename: 'kirimlink-laporan-link.xlsx',
      headers,
      rows,
      numericColumns: [3],
    });
  }

  const logs = await getActivityLogs();
  const headers = [
    'Waktu (WIB)',
    'Username',
    'Isi Komentar',
    'Nama Aturan',
    'Status',
    'DM Terkirim',
    'Balasan Terkirim',
    'Jenis Aktivitas',
    'Catatan Error',
    'ID Event',
  ];

  const rows: CellValue[][] = logs.map((item) => [
    formatTanggalWIB(item.timestamp),
    cleanText(item.username),
    cleanText(item.commentText),
    cleanText(item.ruleName),
    cleanText(item.status),
    formatYaTidak(item.dmSent),
    formatYaTidak(item.replySent),
    cleanText(item.eventType),
    cleanText(item.errorDetail),
    cleanText(item.eventId),
  ]);

  return buildStructuredWorkbook({
    title: 'LAPORAN AKTIVITAS OTOMATIS — KIRIMLINK',
    sheetName: 'Laporan Aktivitas',
    filename: 'kirimlink-laporan-aktivitas.xlsx',
    headers,
    rows,
    numericColumns: [],
  });
}
