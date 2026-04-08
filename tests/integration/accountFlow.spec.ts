import { EventEmitter } from 'node:events';
import { mkdtemp, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import type { Account } from '../../src/shared/types/account.js';
import { resolveAppPaths } from '../../src/main/app/paths.js';
import { ConfigService } from '../../src/main/services/configService.js';
import { Logger } from '../../src/main/utils/logger.js';
import { AccountRepository } from '../../src/main/repositories/accountRepository.js';
import { SessionService } from '../../src/main/services/sessionService.js';
import { AccountService } from '../../src/main/services/accountService.js';
import { WindowService } from '../../src/main/services/windowService.js';

class IntegrationWindow {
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

describe('account integration flow', () => {
  it('persists accounts, restores ready state after close, deletes metadata and survives restart', async () => {
    const baseDir = await mkdtemp(join(tmpdir(), 'user-switcher-integration-'));
    const paths = resolveAppPaths(baseDir);
    const logger = new Logger(paths.logsDir);
    await new ConfigService(paths).initialize();
    const repository = new AccountRepository(paths.accountsFile, logger);
    let accountService!: AccountService;
    let nextWindowId = 1;

    const windowService = new WindowService(
      (() => new IntegrationWindow(nextWindowId++)) as never,
      logger,
      async (accountId) => {
        await accountService.markWindowClosed(accountId);
      }
    );
    const sessionService = {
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
    } as unknown as SessionService;
    const keepAliveService = {
      discoverCandidates: async () => [],
      refresh: async () => ({
        refreshedAt: new Date().toISOString(),
        success: true,
        message: 'ok'
      })
    };
    accountService = new AccountService(
      repository,
      sessionService,
      {
        importFromFile: async () => ({
          importedCount: 0,
          cancelled: true
        })
      } as never,
      keepAliveService as never,
      windowService,
      logger,
      {
        idFactory: () => 'integration-id'
      }
    );

    const createdAccounts = await accountService.createAccount({
      name: 'Alpha',
      group: '工作',
      url: 'https://example.com'
    });

    expect(createdAccounts).toHaveLength(1);
    const persistedAfterCreate = JSON.parse(await readFile(paths.accountsFile, 'utf-8')) as {
      accounts: Account[];
    };
    expect(persistedAfterCreate.accounts).toHaveLength(1);

    await windowService.close('integration-id');
    const afterClose = await accountService.listAccounts();
    expect(afterClose[0]?.status).toBe('ready');

    const restartedService = new AccountService(
      repository,
      sessionService,
      {
        importFromFile: async () => ({
          importedCount: 0,
          cancelled: true
        })
      } as never,
      keepAliveService as never,
      windowService,
      logger
    );
    const restartedAccounts = await restartedService.initialize();
    expect(restartedAccounts[0]?.status).toBe('ready');

    const afterDelete = await accountService.deleteAccount('integration-id');
    expect(afterDelete).toEqual([]);
  });
});
