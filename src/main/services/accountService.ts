import { BrowserWindow, type Cookie } from 'electron';
import { randomUUID } from 'node:crypto';
import type {
  Account,
  AccountInput,
  CookieAuditEntry,
  CookieUpdateSource,
  KeepAliveCandidate,
  KeepAliveConfig
} from '../../shared/types/account.js';
import type {
  AccountCookiesResult,
  CookieImportResult,
  KeepAliveDiscoveryResult,
  KeepAliveSettingsInput
} from '../../shared/types/api.js';
import type { AccountRepository } from '../repositories/accountRepository.js';
import type { Logger } from '../utils/logger.js';
import { AppError } from '../utils/errors.js';
import { validateAccountGroup, validateAccountName, validateAccountUrl } from '../utils/validators.js';
import type { SessionService } from './sessionService.js';
import type { SessionImportService } from './sessionImportService.js';
import type { KeepAliveService } from './keepAliveService.js';
import type { WindowService } from './windowService.js';

const DEFAULT_KEEP_ALIVE_INTERVAL_MINUTES = 60;
const MIN_KEEP_ALIVE_INTERVAL_MINUTES = 5;
const KEEP_ALIVE_CAPTURE_DURATION_SECONDS = 20;
const KEEP_ALIVE_TICK_MS = 60_000;
const COOKIE_AUDIT_FLUSH_MS = 400;

export interface AccountServiceOptions {
  idFactory?: () => string;
  onAccountsChanged?: (accounts: Account[]) => Promise<void> | void;
}

export class AccountService {
  private readonly idFactory: () => string;
  private readonly onAccountsChanged?: (accounts: Account[]) => Promise<void> | void;
  private readonly runningKeepAliveAccounts = new Set<string>();
  private readonly cookieSourceByAccount = new Map<string, CookieUpdateSource>();
  private readonly cookieChangeListeners = new Map<
    string,
    (event: unknown, cookie: Cookie, cause: string, removed: boolean) => void
  >();
  private readonly pendingCookieAudit = new Map<string, Record<string, CookieAuditEntry | null>>();
  private readonly cookieAuditFlushTimers = new Map<string, NodeJS.Timeout>();
  private keepAliveTimer?: NodeJS.Timeout;

  public constructor(
    private readonly repository: AccountRepository,
    private readonly sessionService: SessionService,
    private readonly sessionImportService: SessionImportService,
    private readonly keepAliveService: KeepAliveService,
    private readonly windowService: WindowService,
    private readonly logger: Logger,
    options: AccountServiceOptions = {}
  ) {
    this.idFactory = options.idFactory ?? randomUUID;
    this.onAccountsChanged = options.onAccountsChanged;
  }

  public async initialize(): Promise<Account[]> {
    const accounts = await this.repository.list();
    const seenPartitions = new Set<string>();
    let changed = false;

    const normalizedAccounts = accounts.map((account) => {
      let nextStatus = account.status === 'window_open' ? 'ready' : account.status;

      if (seenPartitions.has(account.partition)) {
        nextStatus = 'error';
      }

      seenPartitions.add(account.partition);

      const normalized = this.normalizeAccount(
        nextStatus !== account.status
          ? {
              ...account,
              status: nextStatus,
              updatedAt: new Date().toISOString()
            }
          : account
      );

      if (JSON.stringify(normalized) !== JSON.stringify(account)) {
        changed = true;
      }

      return normalized;
    });

    if (changed) {
      const savedAccounts = await this.repository.saveAll(normalizedAccounts);
      savedAccounts.forEach((account) => {
        this.ensureCookieTracking(account);
      });
      await this.emitAccountsChanged(savedAccounts);
      return savedAccounts;
    }

    normalizedAccounts.forEach((account) => {
      this.ensureCookieTracking(account);
    });
    return normalizedAccounts;
  }

  public startKeepAliveScheduler(): void {
    if (this.keepAliveTimer) {
      return;
    }

    this.keepAliveTimer = setInterval(() => {
      void this.runScheduledKeepAlive();
    }, KEEP_ALIVE_TICK_MS);

    void this.runScheduledKeepAlive();
  }

  public async listAccounts(): Promise<Account[]> {
    return this.loadAccounts();
  }

  public async createAccount(input: AccountInput): Promise<Account[]> {
    const now = new Date().toISOString();
    const name = validateAccountName(input.name);
    const group = validateAccountGroup(input.group);
    const url = validateAccountUrl(input.url);
    const id = this.idFactory();
    const partition = this.sessionService.createPartition(id);
    const existingAccounts = await this.repository.list();

    if (existingAccounts.some((account) => account.id === id)) {
      throw new AppError('ACCOUNT_ID_EXISTS', '生成的账号 ID 重复，请重试。');
    }

    if (existingAccounts.some((account) => account.partition === partition)) {
      throw new AppError('ACCOUNT_PARTITION_EXISTS', '生成的账号会话容器重复，请重试。');
    }

    const account: Account = {
      id,
      name,
      group,
      url,
      partition,
      createdAt: now,
      updatedAt: now,
      status: 'ready',
      keepAlive: this.createDefaultKeepAliveConfig(url),
      cookieAudit: {}
    };

    const createdAccounts = await this.normalizeAndPersistAccounts(await this.repository.create(account));
    this.ensureCookieTracking(account);
    await this.emitAccountsChanged(createdAccounts);
    await this.logger.info('AccountService', 'createAccount', '账号已创建。', id);

    try {
      return await this.openAccount(id);
    } catch (error) {
      const updatedAccounts = await this.normalizeAndPersistAccounts(
        await this.repository.update(id, (current) => ({
          ...current,
          status: 'error',
          updatedAt: new Date().toISOString()
        }))
      );
      await this.emitAccountsChanged(updatedAccounts);
      await this.logger.error('AccountService', 'createAccount', '创建后自动打开失败。', id, error);
      throw new AppError('ACCOUNT_CREATED_WINDOW_FAILED', '账号已创建，但首次打开窗口失败。');
    }
  }

  public async updateAccount(accountId: string, input: AccountInput): Promise<Account[]> {
    const name = validateAccountName(input.name);
    const group = validateAccountGroup(input.group);
    const url = validateAccountUrl(input.url);
    const account = await this.requireAccount(accountId);

    const nextStatus =
      account.status === 'deleting'
        ? 'deleting'
        : this.windowService.isOpen(accountId)
          ? 'window_open'
          : account.status === 'error'
            ? 'error'
            : 'ready';

    const accounts = await this.normalizeAndPersistAccounts(
      await this.repository.update(accountId, (current) => ({
        ...current,
        name,
        group,
        url,
        status: nextStatus,
        updatedAt: new Date().toISOString()
      }))
    );
    await this.emitAccountsChanged(accounts);

    await this.logger.info('AccountService', 'updateAccount', '账号已更新。', accountId);
    return accounts;
  }

  public async deleteAccount(accountId: string): Promise<Account[]> {
    const account = await this.requireAccount(accountId);
    const previousStatus = account.status;

    await this.repository.update(accountId, (current) => ({
      ...current,
      status: 'deleting',
      updatedAt: new Date().toISOString()
    }));

    try {
      this.detachCookieTracking(account);
      await this.windowService.close(accountId);
      await this.sessionService.clearSessionData(account);
      this.runningKeepAliveAccounts.delete(accountId);
      const accounts = await this.normalizeAndPersistAccounts(await this.repository.delete(accountId));
      await this.emitAccountsChanged(accounts);
      await this.logger.info('AccountService', 'deleteAccount', '账号已删除。', accountId);
      return accounts;
    } catch (error) {
      const restoredAccounts = await this.normalizeAndPersistAccounts(
        await this.repository.update(accountId, (current) => ({
          ...current,
          status: previousStatus === 'window_open' ? 'ready' : previousStatus,
          updatedAt: new Date().toISOString()
        }))
      );
      await this.emitAccountsChanged(restoredAccounts);
      await this.logger.error('AccountService', 'deleteAccount', '删除账号失败。', accountId, error);
      throw error;
    }
  }

  public async openAccount(accountId: string): Promise<Account[]> {
    return this.openAccountWindow(accountId, false);
  }

  public async openAccountInNewWindow(accountId: string): Promise<Account[]> {
    return this.openAccountWindow(accountId, true);
  }

  private async openAccountWindow(accountId: string, forceNewWindow: boolean): Promise<Account[]> {
    const account = await this.requireAccount(accountId);
    this.ensureCookieTracking(account);

    if (account.status === 'deleting') {
      throw new AppError('ACCOUNT_DELETING', '账号正在删除中。');
    }

    const hasDuplicatePartition = (await this.repository.list()).filter(
      (item) => item.partition === account.partition
    ).length > 1;

    if (hasDuplicatePartition) {
      const updatedAccounts = await this.normalizeAndPersistAccounts(
        await this.repository.update(accountId, (current) => ({
          ...current,
          status: 'error',
          updatedAt: new Date().toISOString()
        }))
      );
      await this.emitAccountsChanged(updatedAccounts);
      throw new AppError('ACCOUNT_PARTITION_DUPLICATED', '检测到重复 partition，当前账号已被阻止打开。');
    }

    const previousStatus = account.status;
    const openedAt = new Date().toISOString();

    const openingAccounts = await this.normalizeAndPersistAccounts(
      await this.repository.update(accountId, (current) => ({
        ...current,
        status: 'window_open',
        lastOpenedAt: openedAt,
        updatedAt: openedAt
      }))
    );
    await this.emitAccountsChanged(openingAccounts);

    try {
      await this.windowService.open({
        ...account,
        status: 'window_open',
        lastOpenedAt: openedAt,
        updatedAt: openedAt
      }, { forceNewWindow });

      const accounts = await this.loadAccounts();
      await this.emitAccountsChanged(accounts);
      return accounts;
    } catch (error) {
      const restoredAccounts = await this.normalizeAndPersistAccounts(
        await this.repository.update(accountId, (current) => ({
          ...current,
          status: previousStatus === 'window_open' ? 'ready' : 'error',
          updatedAt: new Date().toISOString()
        }))
      );
      await this.emitAccountsChanged(restoredAccounts);
      await this.logger.error('AccountService', 'openAccount', '打开账号窗口失败。', accountId, error);
      throw new AppError('ACCOUNT_OPEN_FAILED', '打开账号窗口失败。');
    }
  }

  public async importCookies(accountId: string): Promise<CookieImportResult> {
    const account = await this.requireAccount(accountId);
    this.ensureCookieTracking(account);
    const result = await this.withCookieSource(accountId, 'cookie_import', async () =>
      this.sessionImportService.importFromFile(account)
    );

    if (result.cancelled) {
      return {
        ...result,
        accounts: await this.loadAccounts()
      };
    }

    const accounts = await this.loadAccounts();
    await this.emitAccountsChanged(accounts);
    await this.logger.info(
      'AccountService',
      'importCookies',
      `Cookie 导入完成，数量 ${result.importedCount}。`,
      accountId
    );

    return {
      ...result,
      accounts
    };
  }

  public async discoverKeepAliveCandidates(accountId: string): Promise<KeepAliveDiscoveryResult> {
    await this.openAccount(accountId);

    const account = await this.requireAccount(accountId);
    const webContentsId = this.getAccountWindowWebContentsId(accountId);

    if (!webContentsId) {
      throw new AppError('ACCOUNT_WINDOW_NOT_FOUND', '找不到账号窗口，无法抓取保活候选地址。');
    }

    const candidates = await this.keepAliveService.discoverCandidates(
      account,
      webContentsId,
      KEEP_ALIVE_CAPTURE_DURATION_SECONDS * 1000
    );

    const accounts = await this.normalizeAndPersistAccounts(
      await this.repository.update(accountId, (current) => {
        const keepAlive = this.normalizeKeepAliveConfig(current.keepAlive);
        const selectedCandidate = keepAlive.selectedCandidateId
          ? candidates.find((candidate) => candidate.id === keepAlive.selectedCandidateId)
          : undefined;

        return {
          ...current,
          keepAlive: {
            ...keepAlive,
            candidates,
            selectedCandidateId: selectedCandidate?.id,
            selectedUrl: selectedCandidate?.url
          },
          updatedAt: new Date().toISOString()
        };
      })
    );
    await this.emitAccountsChanged(accounts);

    return {
      accounts,
      candidates,
      captureDurationSeconds: KEEP_ALIVE_CAPTURE_DURATION_SECONDS
    };
  }

  public async saveKeepAliveSettings(accountId: string, input: KeepAliveSettingsInput): Promise<Account[]> {
    const account = await this.requireAccount(accountId);
    const intervalMinutes = Math.max(
      MIN_KEEP_ALIVE_INTERVAL_MINUTES,
      Math.floor(Number(input.intervalMinutes) || DEFAULT_KEEP_ALIVE_INTERVAL_MINUTES)
    );
    const currentKeepAlive = this.normalizeKeepAliveConfig(account.keepAlive);
    const selectedCandidate = input.selectedCandidateId
      ? currentKeepAlive.candidates.find((candidate) => candidate.id === input.selectedCandidateId)
      : undefined;
    const fallbackUrl = this.resolveLastSameOriginPageUrl(account, currentKeepAlive);

    if (input.enabled && selectedCandidate && !selectedCandidate.selectable) {
      throw new AppError('KEEP_ALIVE_CANDIDATE_INVALID', '当前选择的地址不适合作为自动保活请求。');
    }

    if (input.enabled && !selectedCandidate && !fallbackUrl) {
      throw new AppError('KEEP_ALIVE_CANDIDATE_REQUIRED', '启用保活前，请先打开同域页面，或抓取并选择一个刷新地址。');
    }

    const accounts = await this.normalizeAndPersistAccounts(
      await this.repository.update(accountId, (current) => {
        const keepAlive = this.normalizeKeepAliveConfig(current.keepAlive);
        return {
          ...current,
          keepAlive: {
            ...keepAlive,
            enabled: input.enabled,
            intervalMinutes,
            selectedCandidateId: selectedCandidate?.id,
            selectedUrl: selectedCandidate?.url,
            lastSameOriginPageUrl: this.resolveLastSameOriginPageUrl(current, keepAlive),
            lastRefreshMessage: input.enabled
              ? keepAlive.lastRefreshMessage
              : '已关闭后台保活。'
          },
          updatedAt: new Date().toISOString()
        };
      })
    );
    await this.emitAccountsChanged(accounts);
    await this.logger.info('AccountService', 'saveKeepAliveSettings', '账号保活配置已更新。', accountId);
    return accounts;
  }

  public async runKeepAliveNow(accountId: string): Promise<Account[]> {
    return this.refreshKeepAliveForAccount(accountId, 'manual');
  }

  public async listAccountCookies(accountId: string): Promise<AccountCookiesResult> {
    const account = await this.requireAccount(accountId);
    this.ensureCookieTracking(account);
    const accountSession = this.sessionService.getSession(account);
    const cookies = await accountSession.cookies.get({});
    const fetchedAt = new Date().toISOString();
    const cookieAudit = account.cookieAudit ?? {};

    return {
      accountId: account.id,
      accountName: account.name,
      fetchedAt,
      lastKeepAliveRefreshedAt: account.keepAlive?.lastRefreshedAt,
      cookies: cookies
        .map((cookie) => {
          const key = this.buildCookieAuditKey(cookie.name, cookie.domain ?? '', cookie.path ?? '/');
          const audit = cookieAudit[key];

          return {
            key,
            name: cookie.name,
            value: cookie.value,
            domain: cookie.domain ?? '',
            path: cookie.path ?? '/',
            secure: Boolean(cookie.secure),
            httpOnly: Boolean(cookie.httpOnly),
            sameSite: cookie.sameSite,
            session: Boolean(cookie.session),
            expirationDate: cookie.expirationDate
              ? new Date(cookie.expirationDate * 1000).toISOString()
              : undefined,
            lastUpdatedAt: audit?.lastUpdatedAt,
            lastUpdateSource: audit?.lastUpdateSource ?? 'unknown'
          };
        })
        .sort((left, right) => left.domain.localeCompare(right.domain) || left.name.localeCompare(right.name))
    };
  }

  public async updateLastSameOriginPage(accountId: string, url: string): Promise<void> {
    const account = await this.repository.getById(accountId);

    if (!account || !this.isSameOrigin(url, account.url)) {
      return;
    }

    const keepAlive = this.normalizeKeepAliveConfig(account.keepAlive);
    if (keepAlive.lastSameOriginPageUrl === url) {
      return;
    }

    const accounts = await this.normalizeAndPersistAccounts(
      await this.repository.update(accountId, (current) => ({
        ...current,
        keepAlive: {
          ...this.normalizeKeepAliveConfig(current.keepAlive),
          lastSameOriginPageUrl: url
        },
        updatedAt: new Date().toISOString()
      }))
    );
    await this.emitAccountsChanged(accounts);
  }

  public async markWindowClosed(accountId: string): Promise<void> {
    const account = await this.repository.getById(accountId);

    if (!account || account.status === 'deleting') {
      return;
    }

    const accounts = await this.normalizeAndPersistAccounts(
      await this.repository.update(accountId, (current) => ({
        ...current,
        status: 'ready',
        updatedAt: new Date().toISOString()
      }))
    );
    await this.emitAccountsChanged(accounts);

    await this.logger.info('AccountService', 'markWindowClosed', '账号窗口关闭，状态已恢复。', accountId);
  }

  private async runScheduledKeepAlive(): Promise<void> {
    const accounts = await this.loadAccounts();

    for (const account of accounts) {
      if (!this.shouldRunScheduledKeepAlive(account)) {
        continue;
      }

      try {
        await this.refreshKeepAliveForAccount(account.id, 'scheduled');
      } catch (error) {
        await this.logger.error('AccountService', 'runScheduledKeepAlive', '后台保活失败。', account.id, error);
      }
    }
  }

  private shouldRunScheduledKeepAlive(account: Account): boolean {
    const keepAlive = this.normalizeKeepAliveConfig(account.keepAlive);

    if (
      !keepAlive.enabled ||
      account.status === 'deleting' ||
      this.runningKeepAliveAccounts.has(account.id)
    ) {
      return false;
    }

    if (!this.resolveKeepAliveTargetUrl(account, keepAlive)) {
      return false;
    }

    if (!keepAlive.lastRefreshedAt) {
      return true;
    }

    const elapsedMs = Date.now() - new Date(keepAlive.lastRefreshedAt).getTime();
    return elapsedMs >= keepAlive.intervalMinutes * 60_000;
  }

  private async refreshKeepAliveForAccount(
    accountId: string,
    trigger: 'manual' | 'scheduled'
  ): Promise<Account[]> {
    const account = await this.requireAccount(accountId);
    this.ensureCookieTracking(account);
    const keepAlive = this.normalizeKeepAliveConfig(account.keepAlive);
    const targetUrl = this.resolveKeepAliveTargetUrl(account, keepAlive);

    if (!targetUrl) {
      throw new AppError('KEEP_ALIVE_NOT_CONFIGURED', '请先打开一个同域页面，或抓取并选择一个保活地址。');
    }

    if (this.runningKeepAliveAccounts.has(accountId)) {
      return this.loadAccounts();
    }

    this.runningKeepAliveAccounts.add(accountId);

    try {
      const runningAccounts = await this.normalizeAndPersistAccounts(
        await this.repository.update(accountId, (current) => ({
          ...current,
          keepAlive: {
            ...this.normalizeKeepAliveConfig(current.keepAlive),
            lastRefreshStatus: 'running',
            lastRefreshMessage: trigger === 'scheduled' ? '后台保活请求进行中。' : '正在手动刷新保活请求。'
          },
          updatedAt: new Date().toISOString()
        }))
      );
      await this.emitAccountsChanged(runningAccounts);

      const result = await this.withCookieSource(accountId, 'keep_alive', async () =>
        this.keepAliveService.refresh(account, targetUrl)
      );
      const nextUrl =
        result.finalUrl && this.isSameOrigin(result.finalUrl, account.url) ? result.finalUrl : targetUrl;
      const accounts = await this.normalizeAndPersistAccounts(
        await this.repository.update(accountId, (current) => ({
          ...current,
          keepAlive: {
            ...this.normalizeKeepAliveConfig(current.keepAlive),
            lastSameOriginPageUrl:
              nextUrl,
            selectedUrl: nextUrl,
            lastRefreshedAt: result.refreshedAt,
            lastRefreshStatus: result.success ? 'success' : 'error',
            lastRefreshMessage: result.message
          },
          updatedAt: result.refreshedAt
        }))
      );
      await this.emitAccountsChanged(accounts);
      return accounts;
    } finally {
      this.runningKeepAliveAccounts.delete(accountId);
    }
  }

  private getAccountWindowWebContentsId(accountId: string): number | undefined {
    const windowId = this.windowService
      .getRegistrySnapshot()
      .find((item) => item.accountId === accountId)?.browserWindowId;

    if (!windowId) {
      return undefined;
    }

    return BrowserWindow.fromId(windowId)?.webContents.id;
  }

  private createDefaultKeepAliveConfig(defaultUrl?: string): KeepAliveConfig {
    return {
      enabled: true,
      intervalMinutes: DEFAULT_KEEP_ALIVE_INTERVAL_MINUTES,
      lastSameOriginPageUrl: defaultUrl,
      candidates: [],
      lastRefreshStatus: 'idle'
    };
  }

  private ensureCookieTracking(account: Account): void {
    if (this.cookieChangeListeners.has(account.id)) {
      return;
    }

    const accountSession = this.sessionService.getSession(account);
    const listener = (_event: unknown, cookie: Cookie, _cause: string, removed: boolean) => {
      const domain = cookie.domain ?? '';
      const path = cookie.path ?? '/';
      const key = this.buildCookieAuditKey(cookie.name, domain, path);

      this.queueCookieAuditUpdate(
        account.id,
        key,
        removed
          ? null
          : {
              key,
              name: cookie.name,
              domain,
              path,
              lastUpdatedAt: new Date().toISOString(),
              lastUpdateSource: this.cookieSourceByAccount.get(account.id) ?? 'page_auto'
            }
      );
    };

    accountSession.cookies.on('changed', listener);
    this.cookieChangeListeners.set(account.id, listener);
  }

  private detachCookieTracking(account: Account): void {
    const listener = this.cookieChangeListeners.get(account.id);

    if (listener) {
      this.sessionService.getSession(account).cookies.removeListener('changed', listener);
      this.cookieChangeListeners.delete(account.id);
    }

    const flushTimer = this.cookieAuditFlushTimers.get(account.id);
    if (flushTimer) {
      clearTimeout(flushTimer);
      this.cookieAuditFlushTimers.delete(account.id);
    }

    this.pendingCookieAudit.delete(account.id);
    this.cookieSourceByAccount.delete(account.id);
  }

  private queueCookieAuditUpdate(accountId: string, key: string, entry: CookieAuditEntry | null): void {
    const current = this.pendingCookieAudit.get(accountId) ?? {};
    current[key] = entry;
    this.pendingCookieAudit.set(accountId, current);

    const existingTimer = this.cookieAuditFlushTimers.get(accountId);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    const timer = setTimeout(() => {
      this.cookieAuditFlushTimers.delete(accountId);
      void this.flushCookieAudit(accountId);
    }, COOKIE_AUDIT_FLUSH_MS);

    this.cookieAuditFlushTimers.set(accountId, timer);
  }

  private async flushCookieAudit(accountId: string): Promise<void> {
    const pending = this.pendingCookieAudit.get(accountId);

    if (!pending || Object.keys(pending).length === 0) {
      return;
    }

    this.pendingCookieAudit.delete(accountId);

    try {
      const accounts = await this.normalizeAndPersistAccounts(
        await this.repository.update(accountId, (current) => {
          const cookieAudit = this.normalizeCookieAudit(current.cookieAudit);

          for (const [key, entry] of Object.entries(pending)) {
            if (!entry) {
              delete cookieAudit[key];
              continue;
            }

            cookieAudit[key] = entry;
          }

          return {
            ...current,
            cookieAudit
          };
        })
      );
      await this.emitAccountsChanged(accounts);
    } catch (error) {
      await this.logger.error('AccountService', 'flushCookieAudit', '持久化 Cookie 元数据失败。', accountId, error);
    }
  }

  private async withCookieSource<T>(
    accountId: string,
    source: CookieUpdateSource,
    action: () => Promise<T>
  ): Promise<T> {
    const previousSource = this.cookieSourceByAccount.get(accountId);
    this.cookieSourceByAccount.set(accountId, source);

    try {
      return await action();
    } finally {
      if (previousSource) {
        this.cookieSourceByAccount.set(accountId, previousSource);
      } else {
        this.cookieSourceByAccount.delete(accountId);
      }
    }
  }

  private normalizeKeepAliveConfig(keepAlive?: KeepAliveConfig): KeepAliveConfig {
    const defaultConfig = this.createDefaultKeepAliveConfig();
    const shouldMigrateLegacyDisabledDefault =
      keepAlive?.enabled === false &&
      !keepAlive.lastRefreshedAt &&
      !keepAlive.lastRefreshMessage;

    return {
      ...defaultConfig,
      ...keepAlive,
      enabled: shouldMigrateLegacyDisabledDefault ? true : keepAlive?.enabled ?? defaultConfig.enabled,
      lastRefreshStatus: keepAlive?.lastRefreshStatus === 'running' ? 'idle' : keepAlive?.lastRefreshStatus ?? 'idle',
      intervalMinutes: Math.max(
        MIN_KEEP_ALIVE_INTERVAL_MINUTES,
        Math.floor(Number(keepAlive?.intervalMinutes) || defaultConfig.intervalMinutes)
      ),
      candidates: this.normalizeCandidates(keepAlive?.candidates ?? [])
    };
  }

  private normalizeCandidates(candidates: KeepAliveCandidate[]): KeepAliveCandidate[] {
    return candidates.map((candidate) => ({
      ...candidate,
      method: candidate.method.toUpperCase(),
      hits: Math.max(1, Math.floor(Number(candidate.hits) || 1)),
      selectable: Boolean(candidate.selectable),
      sameOrigin: Boolean(candidate.sameOrigin)
    }));
  }

  private normalizeCookieAudit(cookieAudit?: Record<string, CookieAuditEntry>): Record<string, CookieAuditEntry> {
    return Object.fromEntries(
      Object.entries(cookieAudit ?? {}).map(([key, entry]) => [
        key,
        {
          key: entry.key || key,
          name: entry.name,
          domain: entry.domain,
          path: entry.path || '/',
          lastUpdatedAt: entry.lastUpdatedAt,
          lastUpdateSource: entry.lastUpdateSource ?? 'unknown'
        }
      ])
    );
  }

  private resolveKeepAliveTargetUrl(account: Account, keepAlive: KeepAliveConfig): string | undefined {
    const currentUrl = this.windowService.getCurrentUrl(account.id);

    if (currentUrl && this.isSameOrigin(currentUrl, account.url)) {
      return currentUrl;
    }

    if (keepAlive.selectedUrl && this.isSameOrigin(keepAlive.selectedUrl, account.url)) {
      return keepAlive.selectedUrl;
    }

    return this.resolveLastSameOriginPageUrl(account, keepAlive);
  }

  private resolveLastSameOriginPageUrl(account: Account, keepAlive: KeepAliveConfig): string | undefined {
    if (keepAlive.lastSameOriginPageUrl && this.isSameOrigin(keepAlive.lastSameOriginPageUrl, account.url)) {
      return keepAlive.lastSameOriginPageUrl;
    }

    return this.isSameOrigin(account.url, account.url) ? account.url : undefined;
  }

  private isSameOrigin(left: string, right: string): boolean {
    try {
      return new URL(left).origin === new URL(right).origin;
    } catch {
      return false;
    }
  }

  private normalizeAccount(account: Account): Account {
    return {
      ...account,
      group: validateAccountGroup(account.group ?? ''),
      keepAlive: this.normalizeKeepAliveConfig(account.keepAlive),
      cookieAudit: this.normalizeCookieAudit(account.cookieAudit)
    };
  }

  private async requireAccount(accountId: string): Promise<Account> {
    const account = await this.repository.getById(accountId);

    if (!account) {
      throw new AppError('ACCOUNT_NOT_FOUND', '账号不存在。');
    }

    return this.normalizeAccount(account);
  }

  private async loadAccounts(): Promise<Account[]> {
    return this.normalizeAndPersistAccounts(await this.repository.list());
  }

  private async normalizeAndPersistAccounts(accounts: Account[]): Promise<Account[]> {
    const normalizedAccounts = accounts.map((account) => this.normalizeAccount(account));

    if (
      normalizedAccounts.length === accounts.length &&
      normalizedAccounts.every((account, index) => JSON.stringify(account) === JSON.stringify(accounts[index]))
    ) {
      return normalizedAccounts;
    }

    return this.repository.saveAll(normalizedAccounts);
  }

  private async emitAccountsChanged(accounts: Account[]): Promise<void> {
    await this.onAccountsChanged?.(accounts);
  }

  private buildCookieAuditKey(name: string, domain: string, path: string): string {
    return `${name}::${domain}::${path}`;
  }
}
