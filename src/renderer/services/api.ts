import type { Account, AccountInput } from '@shared/types/account.js';
import type {
  AccountCookiesResult,
  ApiResult,
  CookieImportResult,
  KeepAliveDiscoveryResult,
  KeepAliveSettingsInput
} from '@shared/types/api.js';

function unwrap<T>(result: ApiResult<T>): T {
  if (!result.ok) {
    throw new Error(result.error.message);
  }

  return result.data;
}

export async function listAccounts(): Promise<Account[]> {
  return unwrap(await window.userSwitcher.listAccounts());
}

export async function createAccount(input: AccountInput): Promise<Account[]> {
  return unwrap(await window.userSwitcher.createAccount(input));
}

export async function updateAccount(accountId: string, input: AccountInput): Promise<Account[]> {
  return unwrap(await window.userSwitcher.updateAccount(accountId, input));
}

export async function deleteAccount(accountId: string): Promise<Account[]> {
  return unwrap(await window.userSwitcher.deleteAccount(accountId));
}

export async function openAccount(accountId: string): Promise<Account[]> {
  return unwrap(await window.userSwitcher.openAccount(accountId));
}

export async function openAccountInNewWindow(accountId: string): Promise<Account[]> {
  return unwrap(await window.userSwitcher.openAccountInNewWindow(accountId));
}

export async function importCookies(accountId: string): Promise<CookieImportResult> {
  return unwrap(await window.userSwitcher.importCookies(accountId));
}

export async function listAccountCookies(accountId: string): Promise<AccountCookiesResult> {
  return unwrap(await window.userSwitcher.listAccountCookies(accountId));
}

export async function discoverKeepAliveCandidates(accountId: string): Promise<KeepAliveDiscoveryResult> {
  return unwrap(await window.userSwitcher.discoverKeepAliveCandidates(accountId));
}

export async function saveKeepAliveSettings(
  accountId: string,
  input: KeepAliveSettingsInput
): Promise<Account[]> {
  return unwrap(await window.userSwitcher.saveKeepAliveSettings(accountId, input));
}

export async function runKeepAliveNow(accountId: string): Promise<Account[]> {
  return unwrap(await window.userSwitcher.runKeepAliveNow(accountId));
}
