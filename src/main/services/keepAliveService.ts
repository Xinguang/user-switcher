import { createHash } from 'node:crypto';
import type { Account, KeepAliveCandidate } from '../../shared/types/account.js';
import type { SessionService } from './sessionService.js';
import type { Logger } from '../utils/logger.js';
import { AppError } from '../utils/errors.js';

const DEFAULT_CAPTURE_DURATION_MS = 20_000;
const SELECTABLE_RESOURCE_TYPES = new Set(['mainFrame', 'subFrame', 'xhr', 'media', 'other']);
const SELECTABLE_METHODS = new Set(['GET', 'HEAD']);

interface CompletedRequestDetails {
  url: string;
  method: string;
  statusCode: number;
  resourceType: string;
  webContentsId?: number;
}

export interface KeepAliveRefreshResult {
  refreshedAt: string;
  success: boolean;
  message: string;
  statusCode?: number;
  finalUrl?: string;
  cookieCount?: number;
}

function wait(durationMs: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, durationMs);
  });
}

function isHttpUrl(value: string): boolean {
  return value.startsWith('https://') || value.startsWith('http://');
}

function isSameOrigin(left: string, right: string): boolean {
  try {
    return new URL(left).origin === new URL(right).origin;
  } catch {
    return false;
  }
}

function toCandidateId(method: string, url: string): string {
  return createHash('sha1').update(`${method}:${url}`).digest('hex').slice(0, 16);
}

function isSuccessfulStatus(statusCode: number): boolean {
  return statusCode >= 200 && statusCode < 400;
}

function isSelectable(details: CompletedRequestDetails): boolean {
  const method = details.method.toUpperCase();
  return (
    isHttpUrl(details.url) &&
    SELECTABLE_METHODS.has(method) &&
    isSuccessfulStatus(details.statusCode) &&
    SELECTABLE_RESOURCE_TYPES.has(details.resourceType)
  );
}

export class KeepAliveService {
  public constructor(
    private readonly sessionService: SessionService,
    private readonly logger: Logger
  ) {}

  public async discoverCandidates(
    account: Account,
    webContentsId: number,
    captureDurationMs = DEFAULT_CAPTURE_DURATION_MS
  ): Promise<KeepAliveCandidate[]> {
    const accountSession = this.sessionService.getSession(account);
    const candidates = new Map<string, KeepAliveCandidate>();

    const listener = (details: CompletedRequestDetails) => {
      if (
        details.webContentsId !== webContentsId ||
        !isHttpUrl(details.url) ||
        !isSameOrigin(details.url, account.url)
      ) {
        return;
      }

      const method = details.method.toUpperCase();
      const key = `${method}:${details.url}`;
      const current = candidates.get(key);
      const now = new Date().toISOString();

      if (current) {
        current.hits += 1;
        current.statusCode = details.statusCode;
        current.lastSeenAt = now;
        current.selectable = current.selectable || isSelectable({ ...details, method });
        return;
      }

      candidates.set(key, {
        id: toCandidateId(method, details.url),
        url: details.url,
        method,
        resourceType: details.resourceType,
        hits: 1,
        statusCode: details.statusCode,
        lastSeenAt: now,
        sameOrigin: true,
        selectable: isSelectable({ ...details, method })
      });
    };

    accountSession.webRequest.onCompleted(listener);

    try {
      await wait(captureDurationMs);
    } finally {
      accountSession.webRequest.onCompleted(null);
    }

    const discovered = [...candidates.values()]
      .sort((left, right) => {
        if (left.selectable !== right.selectable) {
          return left.selectable ? -1 : 1;
        }

        if (left.sameOrigin !== right.sameOrigin) {
          return left.sameOrigin ? -1 : 1;
        }

        if (left.hits !== right.hits) {
          return right.hits - left.hits;
        }

        return left.url.localeCompare(right.url);
      })
      .slice(0, 30);

    await this.logger.info(
      'KeepAliveService',
      'discoverCandidates',
      `抓取到 ${discovered.length} 个保活候选地址。`,
      account.id
    );

    return discovered;
  }

  public async refresh(account: Account, targetUrl: string): Promise<KeepAliveRefreshResult> {
    if (!isHttpUrl(targetUrl)) {
      throw new AppError('KEEP_ALIVE_URL_INVALID', '保活地址必须是 HTTP 或 HTTPS。');
    }

    const accountSession = this.sessionService.getSession(account);
    const refreshedAt = new Date().toISOString();

    try {
      const response = await accountSession.fetch(targetUrl, {
        method: 'GET',
        redirect: 'follow'
      });
      const finalUrl = isHttpUrl(response.url) ? response.url : targetUrl;

      await response.arrayBuffer();
      await accountSession.flushStorageData();
      const cookies = await accountSession.cookies.get({
        url: finalUrl
      });

      if (!isSuccessfulStatus(response.status)) {
        return {
          refreshedAt,
          success: false,
          statusCode: response.status,
          finalUrl,
          cookieCount: cookies.length,
          message: `保活请求返回 ${response.status}，当前同会话 Cookies ${cookies.length} 条。`
        };
      }

      const redirected = finalUrl !== targetUrl;
      const redirectNote = redirected ? `，已跟随跳转到 ${finalUrl}` : '';

      return {
        refreshedAt,
        success: true,
        statusCode: response.status,
        finalUrl,
        cookieCount: cookies.length,
        message: `保活请求成功，状态 ${response.status}${redirectNote}，当前同会话 Cookies ${cookies.length} 条。`
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : '保活请求失败。';

      return {
        refreshedAt,
        success: false,
        message
      };
    }
  }
}
