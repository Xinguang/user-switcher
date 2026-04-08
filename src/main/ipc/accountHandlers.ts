import { ipcMain } from 'electron';
import type { Account, AccountInput } from '../../shared/types/account.js';
import type {
  AccountCookiesResult,
  ApiResult,
  CookieImportResult,
  KeepAliveDiscoveryResult,
  KeepAliveSettingsInput
} from '../../shared/types/api.js';
import type { AccountService } from '../services/accountService.js';
import { AppError } from '../utils/errors.js';

function success<T>(data: T): ApiResult<T> {
  return {
    ok: true,
    data
  };
}

function failure(error: unknown): ApiResult<never> {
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

  const message = error instanceof Error ? error.message : '发生未知错误。';
  const details = error instanceof Error ? error.stack : String(error ?? '');

  return {
    ok: false,
    error: {
      code: 'UNEXPECTED_ERROR',
      message,
      details
    }
  };
}

export function registerAccountHandlers(accountService: AccountService): void {
  ipcMain.handle('accounts:list', async (): Promise<ApiResult<Account[]>> => {
    try {
      return success(await accountService.listAccounts());
    } catch (error) {
      return failure(error);
    }
  });

  ipcMain.handle('accounts:create', async (_event, input: AccountInput): Promise<ApiResult<Account[]>> => {
    try {
      return success(await accountService.createAccount(input));
    } catch (error) {
      return failure(error);
    }
  });

  ipcMain.handle(
    'accounts:update',
    async (_event, accountId: string, input: AccountInput): Promise<ApiResult<Account[]>> => {
      try {
        return success(await accountService.updateAccount(accountId, input));
      } catch (error) {
        return failure(error);
      }
    }
  );

  ipcMain.handle('accounts:delete', async (_event, accountId: string): Promise<ApiResult<Account[]>> => {
    try {
      return success(await accountService.deleteAccount(accountId));
    } catch (error) {
      return failure(error);
    }
  });

  ipcMain.handle('accounts:open', async (_event, accountId: string): Promise<ApiResult<Account[]>> => {
    try {
      return success(await accountService.openAccount(accountId));
    } catch (error) {
      return failure(error);
    }
  });

  ipcMain.handle('accounts:open-new-window', async (_event, accountId: string): Promise<ApiResult<Account[]>> => {
    try {
      return success(await accountService.openAccountInNewWindow(accountId));
    } catch (error) {
      return failure(error);
    }
  });

  ipcMain.handle('accounts:import-cookies', async (_event, accountId: string): Promise<ApiResult<CookieImportResult>> => {
    try {
      return success(await accountService.importCookies(accountId));
    } catch (error) {
      return failure(error);
    }
  });

  ipcMain.handle('accounts:cookies:list', async (_event, accountId: string): Promise<ApiResult<AccountCookiesResult>> => {
    try {
      return success(await accountService.listAccountCookies(accountId));
    } catch (error) {
      return failure(error);
    }
  });

  ipcMain.handle(
    'accounts:keep-alive:discover',
    async (_event, accountId: string): Promise<ApiResult<KeepAliveDiscoveryResult>> => {
      try {
        return success(await accountService.discoverKeepAliveCandidates(accountId));
      } catch (error) {
        return failure(error);
      }
    }
  );

  ipcMain.handle(
    'accounts:keep-alive:save',
    async (_event, accountId: string, input: KeepAliveSettingsInput): Promise<ApiResult<Account[]>> => {
      try {
        return success(await accountService.saveKeepAliveSettings(accountId, input));
      } catch (error) {
        return failure(error);
      }
    }
  );

  ipcMain.handle('accounts:keep-alive:run', async (_event, accountId: string): Promise<ApiResult<Account[]>> => {
    try {
      return success(await accountService.runKeepAliveNow(accountId));
    } catch (error) {
      return failure(error);
    }
  });
}
