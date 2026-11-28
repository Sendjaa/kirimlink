import { kvGetJson, kvSetJson } from '@/lib/storage/kv';
import { env } from '@/lib/env';

export interface ConnectedIgAccount {
  id: string;
  label: string;
  igAccountId: string;
  accessToken: string;
  enabled: boolean;
  addedAt: string;
}

interface AccountsStoreData {
  activeAccountId?: string;
  accounts: ConnectedIgAccount[];
}

const REDIS_KEY = 'kirimlink:accounts';
const LOCAL_FILE = 'ig-accounts.json';

async function readStore(): Promise<AccountsStoreData> {
  const stored = await kvGetJson<AccountsStoreData>(REDIS_KEY, LOCAL_FILE);
  return {
    activeAccountId: stored?.activeAccountId,
    accounts: Array.isArray(stored?.accounts) ? stored.accounts : [],
  };
}

async function writeStore(data: AccountsStoreData): Promise<void> {
  await kvSetJson(REDIS_KEY, LOCAL_FILE, data);
}

export async function listIgAccounts(): Promise<{
  activeAccountId?: string;
  accounts: Omit<ConnectedIgAccount, 'accessToken'>[];
}> {
  const store = await readStore();
  return {
    activeAccountId: store.activeAccountId,
    accounts: store.accounts.map(({ accessToken: _ignored, ...safe }) => safe),
  };
}

export async function upsertIgAccount(params: {
  id?: string;
  label: string;
  igAccountId: string;
  accessToken: string;
  enabled?: boolean;
  setActive?: boolean;
}): Promise<Omit<ConnectedIgAccount, 'accessToken'>> {
  const store = await readStore();
  const cleanIgId = params.igAccountId.trim();
  const cleanLabel = params.label.trim() || `Akun ${cleanIgId}`;
  const cleanToken = params.accessToken.trim();

  const existingIdx = store.accounts.findIndex(
    (a) => (params.id && a.id === params.id) || a.igAccountId === cleanIgId
  );

  const item: ConnectedIgAccount =
    existingIdx >= 0
      ? {
          ...store.accounts[existingIdx],
          label: cleanLabel,
          igAccountId: cleanIgId,
          accessToken: cleanToken || store.accounts[existingIdx].accessToken,
          enabled: params.enabled ?? store.accounts[existingIdx].enabled,
        }
      : {
          id:
            params.id?.trim() ||
            `acc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          label: cleanLabel,
          igAccountId: cleanIgId,
          accessToken: cleanToken,
          enabled: params.enabled ?? true,
          addedAt: new Date().toISOString(),
        };

  if (existingIdx >= 0) {
    store.accounts[existingIdx] = item;
  } else {
    store.accounts = [item, ...store.accounts];
  }

  if (params.setActive || !store.activeAccountId) {
    store.activeAccountId = item.id;
  }

  await writeStore(store);
  const { accessToken: _hidden, ...safeItem } = item;
  return safeItem;
}

export async function setActiveIgAccount(accountId: string): Promise<boolean> {
  const store = await readStore();
  const found = store.accounts.find((a) => a.id === accountId);
  if (!found) return false;
  store.activeAccountId = found.id;
  await writeStore(store);
  return true;
}

export async function resolveAccessTokenForAccount(
  igAccountId?: string
): Promise<string> {
  const store = await readStore();

  if (igAccountId) {
    const byIgId = store.accounts.find(
      (a) => a.enabled && a.igAccountId === igAccountId && a.accessToken?.trim()
    );
    if (byIgId?.accessToken) {
      return byIgId.accessToken.trim();
    }
  }

  if (store.activeAccountId) {
    const active = store.accounts.find(
      (a) => a.enabled && a.id === store.activeAccountId && a.accessToken?.trim()
    );
    if (active?.accessToken) {
      return active.accessToken.trim();
    }
  }

  return (
    process.env.INSTAGRAM_ACCESS_TOKEN ||
    env.INSTAGRAM_ACCESS_TOKEN ||
    ''
  ).trim();
}
