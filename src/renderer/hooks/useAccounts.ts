import type {
  AccountCookiesResult,
  CookieImportResult,
  KeepAliveDiscoveryResult,
  KeepAliveSettingsInput
} from '@shared/types/api.js';
import { useEffect, useState } from 'react';
import type { Account, AccountInput } from '@shared/types/account.js';
import * as api from '../services/api.js';

type BusyAction =
  | { kind: 'loading'; accountId?: string }
  | { kind: 'creating' }
  | { kind: 'updating'; accountId: string }
  | { kind: 'deleting'; accountId: string }
  | { kind: 'opening'; accountId: string }
  | { kind: 'opening_new_window'; accountId: string }
  | { kind: 'importing'; accountId: string }
  | { kind: 'loading_cookies'; accountId: string }
  | { kind: 'discovering_keep_alive'; accountId: string }
  | { kind: 'saving_keep_alive'; accountId: string }
  | { kind: 'running_keep_alive'; accountId: string }
  | null;

export function useAccounts() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<BusyAction>({ kind: 'loading' });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    return window.userSwitcher.onAccountsChanged((nextAccounts) => {
      setAccounts(nextAccounts);
      setInitialLoading(false);
    });
  }, []);

  async function refresh(): Promise<void> {
    setInitialLoading(true);
    setBusyAction({ kind: 'loading' });

    try {
      const nextAccounts = await api.listAccounts();
      setAccounts(nextAccounts);
      setError(null);
    } catch (refreshError) {
      setError(refreshError instanceof Error ? refreshError.message : '加载账号失败。');
    } finally {
      setInitialLoading(false);
      setBusyAction(null);
    }
  }

  async function create(input: AccountInput): Promise<void> {
    setBusyAction({ kind: 'creating' });
    setError(null);
    setNotice(null);

    try {
      const nextAccounts = await api.createAccount(input);
      setAccounts(nextAccounts);
      setNotice('账号已创建并尝试打开专属窗口。');
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : '创建账号失败。');
      throw createError;
    } finally {
      setBusyAction(null);
    }
  }

  async function update(accountId: string, input: AccountInput): Promise<void> {
    setBusyAction({ kind: 'updating', accountId });
    setError(null);
    setNotice(null);

    try {
      const nextAccounts = await api.updateAccount(accountId, input);
      setAccounts(nextAccounts);
      setNotice('账号信息已更新。');
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : '更新账号失败。');
      throw updateError;
    } finally {
      setBusyAction(null);
    }
  }

  async function remove(accountId: string): Promise<void> {
    setBusyAction({ kind: 'deleting', accountId });
    setError(null);
    setNotice(null);

    try {
      const nextAccounts = await api.deleteAccount(accountId);
      setAccounts(nextAccounts);
      setNotice('账号及对应会话数据已删除。');
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : '删除账号失败。');
      throw deleteError;
    } finally {
      setBusyAction(null);
    }
  }

  async function open(accountId: string): Promise<void> {
    setBusyAction({ kind: 'opening', accountId });
    setError(null);
    setNotice(null);

    try {
      const nextAccounts = await api.openAccount(accountId);
      setAccounts(nextAccounts);
      setNotice('账号窗口已打开或已聚焦。');
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : '打开账号失败。');
      throw openError;
    } finally {
      setBusyAction(null);
    }
  }

  async function openInNewWindow(accountId: string): Promise<void> {
    setBusyAction({ kind: 'opening_new_window', accountId });
    setError(null);
    setNotice(null);

    try {
      const nextAccounts = await api.openAccountInNewWindow(accountId);
      setAccounts(nextAccounts);
      setNotice('已为当前账号新开一个独立窗口。');
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : '新开账号窗口失败。');
      throw openError;
    } finally {
      setBusyAction(null);
    }
  }

  async function importCookies(accountId: string): Promise<CookieImportResult> {
    setBusyAction({ kind: 'importing', accountId });
    setError(null);
    setNotice(null);

    try {
      const result = await api.importCookies(accountId);
      setAccounts(result.accounts);

      if (result.cancelled) {
        return result;
      }

      setNotice(`已导入 ${result.importedCount} 条 Cookies。`);
      return result;
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : '导入 Cookies 失败。');
      throw importError;
    } finally {
      setBusyAction(null);
    }
  }

  async function listCookies(accountId: string): Promise<AccountCookiesResult> {
    setBusyAction({ kind: 'loading_cookies', accountId });
    setError(null);

    try {
      return await api.listAccountCookies(accountId);
    } catch (cookieError) {
      setError(cookieError instanceof Error ? cookieError.message : '加载 Cookies 失败。');
      throw cookieError;
    } finally {
      setBusyAction(null);
    }
  }

  async function discoverKeepAliveCandidates(accountId: string): Promise<KeepAliveDiscoveryResult> {
    setBusyAction({ kind: 'discovering_keep_alive', accountId });
    setError(null);
    setNotice('已开始抓取 20 秒，请在打开的账号页面里触发会自动刷新的动作。');

    try {
      const result = await api.discoverKeepAliveCandidates(accountId);
      setAccounts(result.accounts);
      setNotice(`已抓取 ${result.candidates.length} 个候选地址，请选择一个最适合做保活的请求。`);
      return result;
    } catch (discoverError) {
      setError(discoverError instanceof Error ? discoverError.message : '抓取保活候选地址失败。');
      throw discoverError;
    } finally {
      setBusyAction(null);
    }
  }

  async function saveKeepAliveSettings(accountId: string, input: KeepAliveSettingsInput): Promise<void> {
    setBusyAction({ kind: 'saving_keep_alive', accountId });
    setError(null);
    setNotice(null);

    try {
      const nextAccounts = await api.saveKeepAliveSettings(accountId, input);
      setAccounts(nextAccounts);
      setNotice(input.enabled ? '后台保活配置已保存。' : '后台保活已关闭。');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : '保存保活配置失败。');
      throw saveError;
    } finally {
      setBusyAction(null);
    }
  }

  async function runKeepAliveNow(accountId: string): Promise<void> {
    setBusyAction({ kind: 'running_keep_alive', accountId });
    setError(null);
    setNotice(null);

    try {
      const nextAccounts = await api.runKeepAliveNow(accountId);
      setAccounts(nextAccounts);
      setNotice('已执行一次保活刷新。');
    } catch (runError) {
      setError(runError instanceof Error ? runError.message : '执行保活刷新失败。');
      throw runError;
    } finally {
      setBusyAction(null);
    }
  }

  return {
    accounts,
    initialLoading,
    busyAction,
    error,
    notice,
    refresh,
    create,
    update,
    remove,
    open,
    openInNewWindow,
    importCookies,
    listCookies,
    discoverKeepAliveCandidates,
    saveKeepAliveSettings,
    runKeepAliveNow
  };
}
