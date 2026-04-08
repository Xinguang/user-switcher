import { app, BrowserWindow } from 'electron';
import { resolveAppPaths } from './paths.js';
import { createMainWindow, loadMainWindow } from '../windows/mainWindow.js';
import { Logger } from '../utils/logger.js';
import { ConfigService } from '../services/configService.js';
import { AccountRepository } from '../repositories/accountRepository.js';
import { SessionService } from '../services/sessionService.js';
import { SessionImportService } from '../services/sessionImportService.js';
import { AccountService } from '../services/accountService.js';
import { KeepAliveService } from '../services/keepAliveService.js';
import { VideoDownloadService } from '../services/videoDownloadService.js';
import { WindowService, defaultAccountWindowFactory } from '../services/windowService.js';
import { registerAccountHandlers } from '../ipc/accountHandlers.js';
import { registerVideoHandlers } from '../ipc/videoHandlers.js';

let handlersRegistered = false;

export async function bootstrapApp(): Promise<void> {
  const dataDir = app.getPath('userData');
  const paths = resolveAppPaths(dataDir);
  const logger = new Logger(paths.logsDir);
  const configService = new ConfigService(paths);

  await configService.initialize();

  const repository = new AccountRepository(paths.accountsFile, logger);
  const sessionService = new SessionService(logger);
  const sessionImportService = new SessionImportService(logger);
  const keepAliveService = new KeepAliveService(sessionService, logger);
  const videoDownloadService = new VideoDownloadService(repository, logger);

  let accountService: AccountService;
  const windowService = new WindowService(defaultAccountWindowFactory, logger, async (accountId) => {
    if (!accountService) {
      return;
    }

    await accountService.markWindowClosed(accountId);
  }, async (accountId, url) => {
    if (!accountService) {
      return;
    }

    await accountService.updateLastSameOriginPage(accountId, url);
  });

  accountService = new AccountService(
    repository,
    sessionService,
    sessionImportService,
    keepAliveService,
    windowService,
    logger,
    {
      onAccountsChanged: async (accounts) => {
        for (const browserWindow of BrowserWindow.getAllWindows()) {
          browserWindow.webContents.send('accounts:changed', accounts);
        }
      }
    }
  );
  await accountService.initialize();
  accountService.startKeepAliveScheduler();

  if (!handlersRegistered) {
    registerAccountHandlers(accountService);
    registerVideoHandlers(videoDownloadService);
    handlersRegistered = true;
  }

  const mainWindow = createMainWindow();
  await loadMainWindow(mainWindow);
}
