import { BrowserWindow } from 'electron';
import { join } from 'node:path';
import type { Account, WindowRegistryItem } from '../../shared/types/account.js';
import type { Logger } from '../utils/logger.js';

const ACCOUNT_WINDOW_USER_AGENT = [
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
  'AppleWebKit/537.36 (KHTML, like Gecko)',
  `Chrome/${process.versions.chrome}`,
  'Safari/537.36'
].join(' ');

export interface WindowHandle {
  id: number;
  isDestroyed(): boolean;
  focus(): void;
  show(): void;
  once(event: 'ready-to-show', listener: () => void): this;
  on(event: 'closed', listener: () => void): this;
  loadURL(url: string): Promise<void>;
  close(): void;
}

export type WindowFactory = (account: Account) => WindowHandle;

export interface OpenWindowResult {
  reusedExistingWindow: boolean;
  registryItem: WindowRegistryItem;
}

interface OpenWindowOptions {
  forceNewWindow?: boolean;
}

interface WindowEntry {
  accountId: string;
  browserWindow: WindowHandle;
  closePromise: Promise<void>;
  resolveClosed: () => void;
  notifyOnClose: boolean;
  closedHandled: boolean;
}

export class WindowService {
  private readonly registry = new Map<string, WindowEntry[]>();

  public constructor(
    private readonly createWindow: WindowFactory,
    private readonly logger: Logger,
    private readonly onWindowClosed: (accountId: string) => Promise<void>,
    private readonly onWindowNavigated?: (accountId: string, url: string) => Promise<void>
  ) {}

  public async open(account: Account, options: OpenWindowOptions = {}): Promise<OpenWindowResult> {
    const existingEntries = this.registry.get(account.id) ?? [];
    const existing = options.forceNewWindow
      ? undefined
      : existingEntries.find((entry) => !entry.browserWindow.isDestroyed())?.browserWindow;

    if (existing && !existing.isDestroyed()) {
      existing.focus();
      return {
        reusedExistingWindow: true,
        registryItem: {
          accountId: account.id,
          browserWindowId: existing.id,
          openedAt: new Date().toISOString()
        }
      };
    }

    const browserWindow = this.createWindow(account);
    let resolveClosed = () => {};
    const closePromise = new Promise<void>((resolve) => {
      resolveClosed = resolve;
    });

    const entry: WindowEntry = {
      accountId: account.id,
      browserWindow,
      closePromise,
      resolveClosed,
      notifyOnClose: false,
      closedHandled: false
    };

    browserWindow.once('ready-to-show', () => {
      browserWindow.show();
    });

    browserWindow.on('closed', () => {
      if (entry.closedHandled) {
        return;
      }

      entry.closedHandled = true;
      this.removeWindowEntry(entry);

      if (entry.notifyOnClose) {
        const hasRemainingWindows = this.isOpen(account.id);

        if (hasRemainingWindows) {
          entry.resolveClosed();
          return;
        }

        void this.onWindowClosed(account.id).finally(() => {
          entry.resolveClosed();
        });
        return;
      }

      entry.resolveClosed();
    });

    try {
      const realWindow = browserWindow as unknown as BrowserWindow;
      realWindow.webContents?.setUserAgent?.(ACCOUNT_WINDOW_USER_AGENT);
      this.attachCurrentWindowOpenPolicy(account.id, realWindow);
      await browserWindow.loadURL(account.url);
      entry.notifyOnClose = true;
      this.addWindowEntry(account.id, entry);
      this.attachNavigationTracking(account.id, browserWindow);
      await this.logger.info('WindowService', 'open', '账号窗口已打开。', account.id);

      return {
        reusedExistingWindow: false,
        registryItem: {
          accountId: account.id,
          browserWindowId: browserWindow.id,
          openedAt: new Date().toISOString()
        }
      };
    } catch (error) {
      this.removeWindowEntry(entry);
      browserWindow.close();
      await this.logger.error('WindowService', 'open', '账号窗口打开失败。', account.id, error);
      throw error;
    }
  }

  public async close(accountId: string): Promise<void> {
    const entries = this.registry.get(accountId)?.filter((entry) => !entry.browserWindow.isDestroyed()) ?? [];

    if (!entries.length) {
      return;
    }

    for (const entry of entries) {
      const { browserWindow } = entry;

      if (!browserWindow.isDestroyed()) {
        browserWindow.close();
      }
    }

    await Promise.all(entries.map((entry) => entry.closePromise));

    await this.logger.info('WindowService', 'close', '账号窗口已关闭。', accountId);
  }

  public isOpen(accountId: string): boolean {
    const entries = this.registry.get(accountId) ?? [];
    return entries.some((entry) => !entry.browserWindow.isDestroyed());
  }

  public getRegistrySnapshot(): WindowRegistryItem[] {
    return [...this.registry.entries()].flatMap(([accountId, entries]) =>
      entries
        .filter((entry) => !entry.browserWindow.isDestroyed())
        .map((entry) => ({
          accountId,
          browserWindowId: entry.browserWindow.id,
          openedAt: new Date().toISOString()
        }))
    );
  }

  public getCurrentUrl(accountId: string): string | undefined {
    const browserWindow = this.registry.get(accountId)?.find((entry) => !entry.browserWindow.isDestroyed())
      ?.browserWindow as unknown as BrowserWindow | undefined;
    const url = browserWindow?.webContents?.getURL?.();
    return url || undefined;
  }

  private addWindowEntry(accountId: string, entry: WindowEntry): void {
    const entries = this.registry.get(accountId) ?? [];
    this.registry.set(accountId, [...entries, entry]);
  }

  private removeWindowEntry(target: WindowEntry): void {
    const entries = this.registry.get(target.accountId) ?? [];
    const nextEntries = entries.filter((entry) => entry !== target && !entry.browserWindow.isDestroyed());

    if (nextEntries.length) {
      this.registry.set(target.accountId, nextEntries);
      return;
    }

    this.registry.delete(target.accountId);
  }

  private attachCurrentWindowOpenPolicy(accountId: string, browserWindow: BrowserWindow): void {
    const webContents = browserWindow.webContents;

    if (!webContents?.setWindowOpenHandler) {
      return;
    }

    webContents.setWindowOpenHandler(({ url }) => {
      if (this.isNavigableHttpUrl(url)) {
        void webContents.loadURL(url);
        void this.logger.info('WindowService', 'setWindowOpenHandler', '已将新窗口请求重定向到当前窗口。', accountId);
      }

      return { action: 'deny' };
    });
  }

  private attachNavigationTracking(accountId: string, browserWindow: WindowHandle): void {
    const realWindow = browserWindow as unknown as BrowserWindow;
    const webContents = realWindow.webContents;

    if (!webContents || !this.onWindowNavigated) {
      return;
    }

    const notify = (url: string) => {
      if (!url) {
        return;
      }

      void this.onWindowNavigated?.(accountId, url);
    };

    webContents.on('did-navigate', (_event, url) => {
      notify(url);
    });
    webContents.on('did-navigate-in-page', (_event, url) => {
      notify(url);
    });
    notify(webContents.getURL());
  }

  private isNavigableHttpUrl(url: string): boolean {
    try {
      const parsedUrl = new URL(url);
      return parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:';
    } catch {
      return false;
    }
  }
}

export function defaultAccountWindowFactory(account: Account): WindowHandle {
  return new BrowserWindow({
    width: 1320,
    height: 900,
    minWidth: 960,
    minHeight: 700,
    title: `${account.name} - ${account.url}`,
    show: false,
    webPreferences: {
      partition: account.partition,
      preload: join(__dirname, '../../preload/index.js'),
      additionalArguments: ['--window-role=account', `--account-id=${account.id}`],
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true
    }
  }) as unknown as WindowHandle;
}
