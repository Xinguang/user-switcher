import { useState } from 'react';
import type { Account } from '@shared/types/account.js';
import type { AccountCookiesResult } from '@shared/types/api.js';
import { AccountFormDialog } from './components/AccountFormDialog.js';
import { AccountList } from './components/AccountList.js';
import { AccountSettingsDialog } from './components/AccountSettingsDialog.js';
import { CookieViewerDialog } from './components/CookieViewerDialog.js';
import { KeepAliveDialog } from './components/KeepAliveDialog.js';
import { useAccounts } from './hooks/useAccounts.js';

export function App() {
  const {
    accounts,
    initialLoading,
    busyAction,
    error,
    notice,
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
  } = useAccounts();
  const [settingsAccountId, setSettingsAccountId] = useState<string | null>(null);
  const [cookieViewerAccountId, setCookieViewerAccountId] = useState<string | null>(null);
  const [cookieViewerResult, setCookieViewerResult] = useState<AccountCookiesResult | null>(null);
  const [keepAliveAccountId, setKeepAliveAccountId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const busyAccountId = busyAction && 'accountId' in busyAction ? busyAction.accountId : undefined;
  const settingsAccount = settingsAccountId ? accounts.find((account) => account.id === settingsAccountId) ?? null : null;
  const keepAliveAccount = keepAliveAccountId
    ? accounts.find((account) => account.id === keepAliveAccountId) ?? null
    : null;
  const cookieViewerAccount = cookieViewerAccountId
    ? accounts.find((account) => account.id === cookieViewerAccountId) ?? null
    : null;
  const existingGroups = [...new Set(accounts.map((account) => account.group).filter(Boolean))].sort((left, right) =>
    left.localeCompare(right, 'zh-CN')
  );

  return (
    <main className="app-shell">
      <section className="toolbar">
        <div className="toolbar-main">
          <div>
            <p className="section-kicker">Account Sessions</p>
            <h2>账号列表</h2>
          </div>
          <label className="search-field">
            <span>检索账号 / 分组 / 网址</span>
            <input
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="例如：客户 A / 素材站 / example.com"
              data-testid="account-search-input"
            />
          </label>
        </div>
        <button className="button primary" type="button" onClick={() => setIsCreateOpen(true)} data-testid="add-account">
          添加账号
        </button>
      </section>

      {error ? (
        <section className="message-banner error" role="alert" data-testid="error-banner">
          {error}
        </section>
      ) : null}

      {notice ? (
        <section className="message-banner success" data-testid="success-banner">
          {notice}
        </section>
      ) : null}

      {initialLoading ? (
        <section className="loading-panel" data-testid="loading-state">
          正在加载账号容器...
        </section>
      ) : (
        <AccountList
          accounts={accounts}
          searchQuery={searchQuery}
          busyActionKind={busyAction?.kind ?? null}
          busyAccountId={busyAccountId}
          onOpen={open}
          onOpenNewWindow={openInNewWindow}
          onConfigure={(account) => setSettingsAccountId(account.id)}
        />
      )}

      <AccountFormDialog
        open={isCreateOpen}
        title="添加账号容器"
        submitLabel="创建并打开"
        loading={busyAction?.kind === 'creating'}
        existingGroups={existingGroups}
        onClose={() => setIsCreateOpen(false)}
        onSubmit={async (input) => {
          await create(input);
          setIsCreateOpen(false);
        }}
      />

      <AccountSettingsDialog
        open={Boolean(settingsAccount)}
        account={settingsAccount}
        existingGroups={existingGroups}
        saving={busyAction?.kind === 'updating' && busyAccountId === settingsAccount?.id}
        deleting={busyAction?.kind === 'deleting' && busyAccountId === settingsAccount?.id}
        openingNewWindow={busyAction?.kind === 'opening_new_window' && busyAccountId === settingsAccount?.id}
        importing={busyAction?.kind === 'importing' && busyAccountId === settingsAccount?.id}
        loadingCookies={busyAction?.kind === 'loading_cookies' && busyAccountId === settingsAccount?.id}
        keepAliveBusy={
          ['discovering_keep_alive', 'saving_keep_alive', 'running_keep_alive'].includes(busyAction?.kind ?? '') &&
          busyAccountId === settingsAccount?.id
        }
        onClose={() => setSettingsAccountId(null)}
        onSubmit={async (input) => {
          if (!settingsAccount) {
            return;
          }

          await update(settingsAccount.id, input);
          setSettingsAccountId(null);
        }}
        onOpenNewWindow={openInNewWindow}
        onImport={importCookies}
        onViewCookies={(account) => {
          setSettingsAccountId(null);
          setCookieViewerAccountId(account.id);
          setCookieViewerResult(null);
          void listCookies(account.id).then((result) => {
            setCookieViewerResult(result);
          });
        }}
        onKeepAlive={(account) => {
          setSettingsAccountId(null);
          setKeepAliveAccountId(account.id);
        }}
        onDelete={async (accountId) => {
          await remove(accountId);
          setSettingsAccountId(null);
        }}
      />

      <KeepAliveDialog
        open={Boolean(keepAliveAccount)}
        account={keepAliveAccount}
        discovering={busyAction?.kind === 'discovering_keep_alive' && busyAction.accountId === keepAliveAccount?.id}
        saving={busyAction?.kind === 'saving_keep_alive' && busyAction.accountId === keepAliveAccount?.id}
        running={busyAction?.kind === 'running_keep_alive' && busyAction.accountId === keepAliveAccount?.id}
        onClose={() => setKeepAliveAccountId(null)}
        onDiscover={discoverKeepAliveCandidates}
        onSave={async (accountId, input) => {
          await saveKeepAliveSettings(accountId, input);
        }}
        onRunNow={runKeepAliveNow}
      />

      <CookieViewerDialog
        open={Boolean(cookieViewerAccount)}
        loading={busyAction?.kind === 'loading_cookies' && busyAction.accountId === cookieViewerAccount?.id}
        result={cookieViewerResult}
        onClose={() => {
          setCookieViewerAccountId(null);
          setCookieViewerResult(null);
        }}
        onRefresh={async () => {
          if (!cookieViewerAccount) {
            return;
          }

          const result = await listCookies(cookieViewerAccount.id);
          setCookieViewerResult(result);
        }}
      />
    </main>
  );
}
