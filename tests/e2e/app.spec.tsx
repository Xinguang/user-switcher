// @vitest-environment jsdom

import { EventEmitter } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import '@testing-library/jest-dom/vitest';
import { act } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Account } from '../../src/shared/types/account.js';
import type { ApiResult } from '../../src/shared/types/api.js';
import { App } from '../../src/renderer/App.js';
import { resolveAppPaths } from '../../src/main/app/paths.js';
import { ConfigService } from '../../src/main/services/configService.js';
import { Logger } from '../../src/main/utils/logger.js';
import { AccountRepository } from '../../src/main/repositories/accountRepository.js';
import { AccountService } from '../../src/main/services/accountService.js';
import { WindowService } from '../../src/main/services/windowService.js';
import { AppError } from '../../src/main/utils/errors.js';

class FakeWindow {
  public readonly id: number;
  private destroyed = false;
  private readyListener?: () => void;
  private closedListener?: () => void;

  public constructor(id: number) {
    this.id = id;
  }

  public isDestroyed(): boolean {
    return this.destroyed;
  }

  public focus(): void {}

  public show(): void {}

  public once(_event: 'ready-to-show', listener: () => void): this {
    this.readyListener = listener;
    return this;
  }

  public on(_event: 'closed', listener: () => void): this {
    this.closedListener = listener;
    return this;
  }

  public async loadURL(): Promise<void> {
    this.readyListener?.();
  }

  public close(): void {
    this.destroyed = true;
    this.closedListener?.();
  }
}

function toApiResult<T>(callback: () => Promise<T>): Promise<ApiResult<T>> {
  return callback()
    .then((data) => ({
      ok: true as const,
      data
    }))
    .catch((error: unknown) => {
      if (error instanceof AppError) {
        return {
          ok: false,
          error: {
            code: error.code,
            message: error.message,
            details: error.details
          }
        };
      }

      const message = error instanceof Error ? error.message : 'unknown error';
      return {
        ok: false,
        error: {
          code: 'UNEXPECTED_ERROR',
          message
        }
      };
    });
}

describe('App end-to-end flow', () => {
  let baseDir = '';

  beforeEach(async () => {
    baseDir = await mkdtemp(join(tmpdir(), 'user-switcher-ui-e2e-'));
  });

  afterEach(async () => {
    await rm(baseDir, { recursive: true, force: true });
  });

  it('runs through add, reopen, edit, multi-account coexistence, and delete', async () => {
    const paths = resolveAppPaths(baseDir);
    const logger = new Logger(paths.logsDir);
    await new ConfigService(paths).initialize();
    const repository = new AccountRepository(paths.accountsFile, logger);

    const listeners = new Set<(accounts: Account[]) => void>();
    let nextWindowId = 1;
    const windowFactoryCalls: string[] = [];
    let accountService!: AccountService;

    const windowService = new WindowService(
      ((account: Account) => {
        windowFactoryCalls.push(account.id);
        return new FakeWindow(nextWindowId++);
      }) as never,
      logger,
      async (accountId) => {
        await accountService.markWindowClosed(accountId);
      }
    );

    accountService = new AccountService(
      repository,
      {
        createPartition(accountId: string) {
          return `persist:account_${accountId}`;
        },
        clearSessionData: async () => {},
        getSession() {
          const cookies = new EventEmitter();
          return {
            cookies: {
              on: cookies.on.bind(cookies),
              removeListener: cookies.removeListener.bind(cookies),
              get: async () => [],
              set: async () => {}
            },
            flushStorageData: async () => {}
          };
        }
      } as never,
      {
        importFromFile: async () => ({
          importedCount: 2,
          sourceFile: '/tmp/cookies.json',
          cancelled: false
        })
      } as never,
      {
        discoverCandidates: async () => [],
        refresh: async () => ({
          refreshedAt: new Date().toISOString(),
          success: true,
          message: 'ok'
        })
      } as never,
      windowService,
      logger,
      {
        idFactory: (() => {
          const ids = ['alpha-id', 'beta-id'];
          return () => ids.shift() ?? `id-${Date.now()}`;
        })(),
        onAccountsChanged: async (accounts) => {
          await act(async () => {
            for (const listener of listeners) {
              listener(accounts);
            }
          });
        }
      }
    );

    await accountService.initialize();

    window.userSwitcher = {
      listAccounts: () => toApiResult(() => accountService.listAccounts()),
      createAccount: (input) => toApiResult(() => accountService.createAccount(input)),
      updateAccount: (accountId, input) => toApiResult(() => accountService.updateAccount(accountId, input)),
      deleteAccount: (accountId) => toApiResult(() => accountService.deleteAccount(accountId)),
      openAccount: (accountId) => toApiResult(() => accountService.openAccount(accountId)),
      openAccountInNewWindow: (accountId) => toApiResult(() => accountService.openAccountInNewWindow(accountId)),
      importCookies: (accountId) => toApiResult(() => accountService.importCookies(accountId)),
      listAccountCookies: (accountId) => toApiResult(() => accountService.listAccountCookies(accountId)),
      discoverKeepAliveCandidates: (accountId) =>
        toApiResult(() => accountService.discoverKeepAliveCandidates(accountId)),
      saveKeepAliveSettings: (accountId, input) =>
        toApiResult(() => accountService.saveKeepAliveSettings(accountId, input)),
      runKeepAliveNow: (accountId) => toApiResult(() => accountService.runKeepAliveNow(accountId)),
      onAccountsChanged: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      }
    };

    render(<App />);
    expect(await screen.findByTestId('empty-state')).toBeInTheDocument();

    const user = userEvent.setup();

    await user.click(screen.getByTestId('add-account'));
    await user.type(screen.getByTestId('account-name-input'), 'Alpha');
    await user.type(screen.getByTestId('account-url-input'), 'https://example.com');
    await user.click(screen.getByTestId('account-submit'));

    const alphaCard = await screen.findByTestId('account-alpha-id');
    await waitFor(() => expect(alphaCard).toHaveTextContent('已打开'));
    await waitFor(() => expect(windowFactoryCalls).toEqual(['alpha-id']));

    await user.click(within(alphaCard).getByRole('button', { name: '配置' }));
    await user.click(screen.getByRole('button', { name: '账号工具' }));
    await user.click(screen.getByTestId('settings-import-cookies'));
    await waitFor(() => expect(screen.getByTestId('success-banner')).toHaveTextContent('已导入 2 条 Cookies。'));
    await user.click(screen.getByRole('button', { name: '关闭' }));

    await act(async () => {
      await windowService.close('alpha-id');
    });
    await waitFor(() => expect(alphaCard).toHaveTextContent('可用'));

    await user.click(within(alphaCard).getByRole('button', { name: '打开' }));
    await waitFor(() => expect(alphaCard).toHaveTextContent('已打开'));
    expect(windowFactoryCalls).toEqual(['alpha-id', 'alpha-id']);

    await waitFor(() =>
      expect(within(alphaCard).getByRole('button', { name: '聚焦' })).toBeEnabled()
    );
    await user.click(within(alphaCard).getByRole('button', { name: '聚焦' }));
    expect(windowFactoryCalls).toEqual(['alpha-id', 'alpha-id']);

    expect(screen.getByTestId('open-account-new-window-alpha-id')).toBeInTheDocument();

    await user.click(screen.getByTestId('add-account'));
    await user.type(screen.getByTestId('account-name-input'), 'Beta');
    await user.type(screen.getByTestId('account-url-input'), 'https://example.com');
    await user.click(screen.getByTestId('account-submit'));

    const betaCard = await screen.findByTestId('account-beta-id');
    await waitFor(() => expect(betaCard).toHaveTextContent('已打开'));
    expect(screen.getAllByRole('article')).toHaveLength(2);

    await user.click(within(betaCard).getByRole('button', { name: '配置' }));
    await user.click(screen.getByRole('button', { name: '删除' }));
    await user.click(screen.getByTestId('settings-delete'));
    await user.click(screen.getByTestId('settings-confirm-delete'));
    await waitFor(() => expect(screen.queryByTestId('account-beta-id')).not.toBeInTheDocument());
  });
});
