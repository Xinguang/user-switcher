import type { Account, AccountInput, CookieUpdateSource, KeepAliveCandidate } from './account';

export interface ApiError {
  code: string;
  message: string;
  details?: string;
}

export type ApiResult<T> =
  | {
      ok: true;
      data: T;
    }
  | {
      ok: false;
      error: ApiError;
    };

export interface CookieImportResult {
  accounts: Account[];
  importedCount: number;
  sourceFile?: string;
  cancelled: boolean;
}

export interface KeepAliveDiscoveryResult {
  accounts: Account[];
  candidates: KeepAliveCandidate[];
  captureDurationSeconds: number;
}

export interface KeepAliveSettingsInput {
  enabled: boolean;
  intervalMinutes: number;
  selectedCandidateId?: string;
}

export interface AccountCookieItem {
  key: string;
  name: string;
  value: string;
  domain: string;
  path: string;
  secure: boolean;
  httpOnly: boolean;
  sameSite: string;
  session: boolean;
  expirationDate?: string;
  lastUpdatedAt?: string;
  lastUpdateSource: CookieUpdateSource;
}

export interface AccountCookiesResult {
  accountId: string;
  accountName: string;
  fetchedAt: string;
  lastKeepAliveRefreshedAt?: string;
  cookies: AccountCookieItem[];
}

export interface AccountApi {
  listAccounts(): Promise<ApiResult<Account[]>>;
  createAccount(input: AccountInput): Promise<ApiResult<Account[]>>;
  updateAccount(accountId: string, input: AccountInput): Promise<ApiResult<Account[]>>;
  deleteAccount(accountId: string): Promise<ApiResult<Account[]>>;
  openAccount(accountId: string): Promise<ApiResult<Account[]>>;
  openAccountInNewWindow(accountId: string): Promise<ApiResult<Account[]>>;
  importCookies(accountId: string): Promise<ApiResult<CookieImportResult>>;
  listAccountCookies(accountId: string): Promise<ApiResult<AccountCookiesResult>>;
  discoverKeepAliveCandidates(accountId: string): Promise<ApiResult<KeepAliveDiscoveryResult>>;
  saveKeepAliveSettings(accountId: string, input: KeepAliveSettingsInput): Promise<ApiResult<Account[]>>;
  runKeepAliveNow(accountId: string): Promise<ApiResult<Account[]>>;
  onAccountsChanged(listener: (accounts: Account[]) => void): () => void;
}

declare global {
  interface Window {
    userSwitcher: AccountApi;
  }
}
