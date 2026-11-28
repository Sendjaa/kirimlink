import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export interface AccountItem {
  id: string;
  label: string;
  igAccountId: string;
  accessToken: string;
}

interface AccountsStore {
  activeAccountId: string;
  accounts: AccountItem[];
}

const DATA_DIR = path.join(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'accounts.json');

function readStore(): AccountsStore {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      const parsed = JSON.parse(raw) as AccountsStore;
      if (Array.isArray(parsed.accounts)) {
        return parsed;
      }
    }
  } catch {
    // fallback ke default jika file rusak
  }

  const envIgId =
    process.env.INSTAGRAM_ACCOUNT_ID ||
    process.env.IG_ACCOUNT_ID ||
    process.env.META_IG_ACCOUNT_ID ||
    '';
  const envToken =
    process.env.META_ACCESS_TOKEN ||
    process.env.IG_ACCESS_TOKEN ||
    process.env.INSTAGRAM_ACCESS_TOKEN ||
    '';

  if (envIgId) {
    return {
      activeAccountId: envIgId,
      accounts: [
        {
          id: envIgId,
          label: 'Akun Utama (.env)',
          igAccountId: envIgId,
          accessToken: envToken,
        },
      ],
    };
  }

  return { activeAccountId: '', accounts: [] };
}

function writeStore(store: AccountsStore) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2), 'utf8');
}

function sanitizeAccounts(accounts: AccountItem[]) {
  return accounts.map(({ id, label, igAccountId }) => ({
    id,
    label,
    igAccountId,
  }));
}

export async function GET() {
  const store = readStore();
  return NextResponse.json({
    accounts: sanitizeAccounts(store.accounts),
    activeAccountId: store.activeAccountId,
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const store = readStore();

    // 1. Ganti akun aktif
    if (body.action === 'switch') {
      const targetId = String(body.accountId || '').trim();
      const exists = store.accounts.some(
        (acc) => acc.id === targetId || acc.igAccountId === targetId
      );
      if (!exists) {
        return NextResponse.json(
          { error: 'Akun tidak ditemukan' },
          { status: 404 }
        );
      }
      store.activeAccountId = targetId;
      writeStore(store);
      return NextResponse.json({
        accounts: sanitizeAccounts(store.accounts),
        activeAccountId: store.activeAccountId,
      });
    }

    // 2. Tambah / perbarui akun
    const igAccountId = String(body.igAccountId || '').trim();
    const label = String(body.label || '').trim() || `IG ${igAccountId}`;
    const accessToken = String(body.accessToken || '').trim();

    if (!igAccountId) {
      return NextResponse.json(
        { error: 'IG Account ID wajib diisi' },
        { status: 400 }
      );
    }

    const existingIdx = store.accounts.findIndex(
      (acc) => acc.id === igAccountId || acc.igAccountId === igAccountId
    );

    const newItem: AccountItem = {
      id: igAccountId,
      label,
      igAccountId,
      accessToken:
        accessToken ||
        (existingIdx !== -1 ? store.accounts[existingIdx].accessToken : ''),
    };

    if (existingIdx !== -1) {
      store.accounts[existingIdx] = newItem;
    } else {
      store.accounts.push(newItem);
    }

    if (body.setActive || !store.activeAccountId) {
      store.activeAccountId = newItem.id;
    }

    writeStore(store);

    return NextResponse.json({
      accounts: sanitizeAccounts(store.accounts),
      activeAccountId: store.activeAccountId,
    });
  } catch {
    return NextResponse.json(
      { error: 'Gagal memproses permintaan akun' },
      { status: 500 }
    );
  }
}
