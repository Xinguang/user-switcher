import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import type { Account, AccountInput } from '../../src/shared/types/account.js';
import { AccountService } from '../../src/main/services/accountService.js';
import { AppError } from '../../src/main/utils/errors.js';

const noopLogger = {
  info: vi.fn(async () => {}),
  error: vi.fn(async () => {})
};

function createAccount(id: string): Account {
  const now = new Date().toISOString();
  return {
    id,
    name: 'Alpha',
    group: '',
    url: 'https://example.com',
    partition: `persist:account_${id}`,
    createdAt: now,
    updatedAt: now,
    status: 'ready',
    keepAlive: {
      enabled: true,
      intervalMinutes: 60,
      lastSameOriginPageUrl: 'https://example.com',
      candidates: [],
      lastRefreshStatus: 'idle'
    }
  };
}

function createKeepAliveService() {
  return {
    discoverCandidates: vi.fn(async () => []),
    refresh: vi.fn(async () => ({
      refreshedAt: new Date().toISOString(),
      success: true,
      message: 'ok'
    }))
  };
}

function createSessionServiceMock() {
  const cookies = new EventEmitter();

  return {
    createPartition: vi.fn((accountId: string) => `persist:account_${accountId}`),
    clearSessionData: vi.fn(async () => {}),
    getSession: vi.fn(() => ({
      cookies: {
        on: cookies.on.bind(cookies),
        removeListener: cookies.removeListener.bind(cookies),
        get: vi.fn(async () => []),
        set: vi.fn(async () => {})
      },
      flushStorageData: vi.fn(async () => {})
    }))
  };
}

function createRepository(initialAccounts: Account[] = []) {
  let accounts = [...initialAccounts];

  return {
    list: vi.fn(async () => [...accounts]),
    getById: vi.fn(async (accountId: string) => accounts.find((account) => account.id === accountId)),
    saveAll: vi.fn(async (nextAccounts: Account[]) => {
      accounts = [...nextAccounts];
      return [...accounts];
    }),
    create: vi.fn(async (account: Account) => {
      accounts = [...accounts, account];
      return [...accounts];
    }),
    update: vi.fn(async (accountId: string, updater: (account: Account) => Account) => {
      accounts = accounts.map((account) => (account.id === accountId ? updater(account) : account));
      return [...accounts];
    }),
    delete: vi.fn(async (accountId: string) => {
      accounts = accounts.filter((account) => account.id !== accountId);
      return [...accounts];
    })
  };
}

describe('AccountService', () => {
  it('creates an account, generates partition and opens the window', async () => {
    const repository = createRepository();
    const windowService = {
      open: vi.fn(async () => ({
        reusedExistingWindow: false,
        registryItem: {
          accountId: 'id-1',
          browserWindowId: 1,
          openedAt: new Date().toISOString()
        }
      })),
      close: vi.fn(async () => {}),
      isOpen: vi.fn(() => false)
    };
    const sessionService = {
      ...createSessionServiceMock()
    };
    const keepAliveService = createKeepAliveService();

    const service = new AccountService(
      repository as never,
      sessionService as never,
      { importFromFile: vi.fn(async () => ({ importedCount: 0, cancelled: true })) } as never,
      keepAliveService as never,
      windowService as never,
      noopLogger as never,
      { idFactory: () => 'id-1' }
    );

    const result = await service.createAccount({ name: ' Alpha ', group: '工作', url: 'https://example.com' });

    expect(result).toHaveLength(1);
    expect(windowService.open).toHaveBeenCalledTimes(1);
    expect(result[0]?.partition).toBe('persist:account_id-1');
    expect(result[0]?.status).toBe('window_open');
    expect(result[0]?.group).toBe('工作');
    expect(result[0]?.keepAlive?.enabled).toBe(true);
    expect(result[0]?.keepAlive?.lastSameOriginPageUrl).toBe('https://example.com/');
  });

  it('rejects duplicate generated account ids', async () => {
    const repository = createRepository([createAccount('id-1')]);
    const keepAliveService = createKeepAliveService();
    const service = new AccountService(
      repository as never,
      {
        ...createSessionServiceMock()
      } as never,
      { importFromFile: vi.fn(async () => ({ importedCount: 0, cancelled: true })) } as never,
      keepAliveService as never,
      {
        open: vi.fn(async () => ({})),
        close: vi.fn(async () => {}),
        isOpen: vi.fn(() => false)
      } as never,
      noopLogger as never,
      { idFactory: () => 'id-1' }
    );

    await expect(
      service.createAccount({ name: 'Alpha', group: '', url: 'https://example.com' } as AccountInput)
    ).rejects.toThrowError(AppError);
  });

  it('closes the window and clears session data before delete', async () => {
    const repository = createRepository([createAccount('id-1')]);
    const windowService = {
      open: vi.fn(async () => ({})),
      close: vi.fn(async () => {}),
      isOpen: vi.fn(() => false)
    };
    const sessionService = {
      ...createSessionServiceMock()
    };
    const keepAliveService = createKeepAliveService();
    const service = new AccountService(
      repository as never,
      sessionService as never,
      { importFromFile: vi.fn(async () => ({ importedCount: 0, cancelled: true })) } as never,
      keepAliveService as never,
      windowService as never,
      noopLogger as never
    );

    const result = await service.deleteAccount('id-1');

    expect(windowService.close).toHaveBeenCalledWith('id-1');
    expect(sessionService.clearSessionData).toHaveBeenCalledTimes(1);
    expect(result).toEqual([]);
  });

  it('imports cookies into an existing account and returns summary', async () => {
    const repository = createRepository([createAccount('id-1')]);
    const sessionImportService = {
      importFromFile: vi.fn(async () => ({
        importedCount: 3,
        sourceFile: '/tmp/cookies.json',
        cancelled: false
      }))
    };
    const keepAliveService = createKeepAliveService();

    const service = new AccountService(
      repository as never,
      {
        ...createSessionServiceMock()
      } as never,
      sessionImportService as never,
      keepAliveService as never,
      {
        open: vi.fn(async () => ({})),
        close: vi.fn(async () => {}),
        isOpen: vi.fn(() => false)
      } as never,
      noopLogger as never
    );

    const result = await service.importCookies('id-1');

    expect(sessionImportService.importFromFile).toHaveBeenCalledTimes(1);
    expect(result.importedCount).toBe(3);
    expect(result.cancelled).toBe(false);
    expect(result.accounts).toHaveLength(1);
  });

  it('updates account name, group and url', async () => {
    const repository = createRepository([createAccount('id-1')]);
    const keepAliveService = createKeepAliveService();
    const service = new AccountService(
      repository as never,
      {
        ...createSessionServiceMock()
      } as never,
      { importFromFile: vi.fn(async () => ({ importedCount: 0, cancelled: true })) } as never,
      keepAliveService as never,
      {
        open: vi.fn(async () => ({})),
        close: vi.fn(async () => {}),
        isOpen: vi.fn(() => false)
      } as never,
      noopLogger as never
    );

    const result = await service.updateAccount('id-1', {
      name: 'Beta',
      group: '客户 A',
      url: 'https://example.org/path'
    });

    expect(result[0]?.name).toBe('Beta');
    expect(result[0]?.group).toBe('客户 A');
    expect(result[0]?.url).toBe('https://example.org/path');
  });

  it('can explicitly open an additional window for the same account', async () => {
    const repository = createRepository([createAccount('id-1')]);
    const windowService = {
      open: vi.fn(async () => ({
        reusedExistingWindow: false,
        registryItem: {
          accountId: 'id-1',
          browserWindowId: 2,
          openedAt: new Date().toISOString()
        }
      })),
      close: vi.fn(async () => {}),
      isOpen: vi.fn(() => true)
    };
    const service = new AccountService(
      repository as never,
      {
        ...createSessionServiceMock()
      } as never,
      { importFromFile: vi.fn(async () => ({ importedCount: 0, cancelled: true })) } as never,
      createKeepAliveService() as never,
      windowService as never,
      noopLogger as never
    );

    const result = await service.openAccountInNewWindow('id-1');

    expect(windowService.open).toHaveBeenCalledWith(expect.objectContaining({ id: 'id-1' }), {
      forceNewWindow: true
    });
    expect(result[0]?.status).toBe('window_open');
  });

  it('saves keep-alive settings with a selected candidate', async () => {
    const account = createAccount('id-1');
    account.keepAlive = {
      ...account.keepAlive!,
      candidates: [
        {
          id: 'candidate-1',
          url: 'https://example.com/api/refresh',
          method: 'GET',
          resourceType: 'xhr',
          hits: 2,
          lastSeenAt: new Date().toISOString(),
          sameOrigin: true,
          selectable: true,
          statusCode: 200
        }
      ]
    };

    const repository = createRepository([account]);
    const keepAliveService = createKeepAliveService();
    const service = new AccountService(
      repository as never,
      {
        ...createSessionServiceMock()
      } as never,
      { importFromFile: vi.fn(async () => ({ importedCount: 0, cancelled: true })) } as never,
      keepAliveService as never,
      {
        open: vi.fn(async () => ({})),
        close: vi.fn(async () => {}),
        isOpen: vi.fn(() => false),
        getRegistrySnapshot: vi.fn(() => [])
      } as never,
      noopLogger as never
    );

    const result = await service.saveKeepAliveSettings('id-1', {
      enabled: true,
      intervalMinutes: 30,
      selectedCandidateId: 'candidate-1'
    });

    expect(result[0]?.keepAlive?.enabled).toBe(true);
    expect(result[0]?.keepAlive?.intervalMinutes).toBe(30);
    expect(result[0]?.keepAlive?.selectedUrl).toBe('https://example.com/api/refresh');
  });

  it('falls back to the last same-origin page when no candidate is selected', async () => {
    const account = createAccount('id-1');
    account.keepAlive = {
      ...account.keepAlive!,
      enabled: true,
      lastSameOriginPageUrl: 'https://example.com/workbench'
    };

    const repository = createRepository([account]);
    const keepAliveService = createKeepAliveService();
    const service = new AccountService(
      repository as never,
      {
        ...createSessionServiceMock()
      } as never,
      { importFromFile: vi.fn(async () => ({ importedCount: 0, cancelled: true })) } as never,
      keepAliveService as never,
      {
        open: vi.fn(async () => ({})),
        close: vi.fn(async () => {}),
        isOpen: vi.fn(() => false),
        getRegistrySnapshot: vi.fn(() => []),
        getCurrentUrl: vi.fn(() => undefined)
      } as never,
      noopLogger as never
    );

    await service.runKeepAliveNow('id-1');

    expect(keepAliveService.refresh).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'id-1' }),
      'https://example.com/workbench'
    );
  });

  it('stores the redirected final page as the next keep-alive target', async () => {
    const account = createAccount('id-1');
    account.keepAlive = {
      ...account.keepAlive!,
      enabled: true,
      selectedUrl: 'https://example.com/login',
      lastSameOriginPageUrl: 'https://example.com/login'
    };

    const repository = createRepository([account]);
    const keepAliveService = {
      discoverCandidates: vi.fn(async () => []),
      refresh: vi.fn(async () => ({
        refreshedAt: new Date().toISOString(),
        success: true,
        message: 'ok',
        finalUrl: 'https://example.com/dashboard',
        cookieCount: 5
      }))
    };
    const service = new AccountService(
      repository as never,
      {
        ...createSessionServiceMock()
      } as never,
      { importFromFile: vi.fn(async () => ({ importedCount: 0, cancelled: true })) } as never,
      keepAliveService as never,
      {
        open: vi.fn(async () => ({})),
        close: vi.fn(async () => {}),
        isOpen: vi.fn(() => false),
        getRegistrySnapshot: vi.fn(() => []),
        getCurrentUrl: vi.fn(() => undefined)
      } as never,
      noopLogger as never
    );

    const result = await service.runKeepAliveNow('id-1');

    expect(result[0]?.keepAlive?.selectedUrl).toBe('https://example.com/dashboard');
    expect(result[0]?.keepAlive?.lastSameOriginPageUrl).toBe('https://example.com/dashboard');
  });

  it('migrates legacy disabled default keep-alive configs to enabled', async () => {
    const repository = createRepository([
      {
        ...createAccount('id-1'),
        keepAlive: {
          enabled: false,
          intervalMinutes: 720,
          candidates: [],
          lastRefreshStatus: 'idle'
        }
      }
    ]);
    const keepAliveService = createKeepAliveService();
    const service = new AccountService(
      repository as never,
      {
        ...createSessionServiceMock()
      } as never,
      { importFromFile: vi.fn(async () => ({ importedCount: 0, cancelled: true })) } as never,
      keepAliveService as never,
      {
        open: vi.fn(async () => ({})),
        close: vi.fn(async () => {}),
        isOpen: vi.fn(() => false),
        getRegistrySnapshot: vi.fn(() => []),
        getCurrentUrl: vi.fn(() => undefined)
      } as never,
      noopLogger as never
    );

    const result = await service.initialize();

    expect(result[0]?.keepAlive?.enabled).toBe(true);
    expect(result[0]?.keepAlive?.intervalMinutes).toBe(720);
  });
});
