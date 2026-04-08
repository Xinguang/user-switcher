import type { CookiesSetDetails } from 'electron';
import { AppError } from './errors.js';

interface CookieImportFileObject {
  cookies?: unknown;
}

interface RawCookieRecord {
  name?: unknown;
  value?: unknown;
  domain?: unknown;
  path?: unknown;
  url?: unknown;
  secure?: unknown;
  httpOnly?: unknown;
  expirationDate?: unknown;
  sameSite?: unknown;
}

const SAME_SITE_MAP: Record<string, CookiesSetDetails['sameSite']> = {
  unspecified: 'unspecified',
  no_restriction: 'no_restriction',
  none: 'no_restriction',
  lax: 'lax',
  strict: 'strict'
};

function normalizeBoolean(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function normalizeString(value: unknown, fieldName: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new AppError('COOKIE_IMPORT_INVALID_FIELD', `Cookie 字段 ${fieldName} 缺失或非法。`);
  }

  return value.trim();
}

function normalizePath(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    return '/';
  }

  return value.startsWith('/') ? value : `/${value}`;
}

function normalizeSameSite(value: unknown): CookiesSetDetails['sameSite'] | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }

  return SAME_SITE_MAP[value.trim().toLowerCase()];
}

function normalizeExpiration(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  return undefined;
}

function normalizeCookie(record: RawCookieRecord, index: number): CookiesSetDetails {
  try {
    const name = normalizeString(record.name, 'name');
    const value = typeof record.value === 'string' ? record.value : '';
    const secure = normalizeBoolean(record.secure, false);
    const httpOnly = normalizeBoolean(record.httpOnly, false);
    const sameSite = normalizeSameSite(record.sameSite);
    const expirationDate = normalizeExpiration(record.expirationDate);

    if (typeof record.url === 'string' && record.url.trim()) {
      const parsedUrl = new URL(record.url.trim());

      return {
        url: parsedUrl.toString(),
        name,
        value,
        secure,
        httpOnly,
        sameSite,
        expirationDate
      };
    }

    const domain = normalizeString(record.domain, 'domain');
    const host = domain.replace(/^\./, '');
    const path = normalizePath(record.path);
    const scheme = secure ? 'https' : 'http';

    return {
      url: `${scheme}://${host}${path}`,
      name,
      value,
      domain,
      path,
      secure,
      httpOnly,
      sameSite,
      expirationDate
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw new AppError(error.code, `第 ${index + 1} 条 Cookie 无法导入：${error.message}`);
    }

    throw error;
  }
}

function extractCookies(payload: unknown): RawCookieRecord[] {
  if (Array.isArray(payload)) {
    return payload as RawCookieRecord[];
  }

  if (payload && typeof payload === 'object' && Array.isArray((payload as CookieImportFileObject).cookies)) {
    return (payload as CookieImportFileObject).cookies as RawCookieRecord[];
  }

  throw new AppError(
    'COOKIE_IMPORT_UNSUPPORTED_FORMAT',
    '仅支持 Cookie JSON 数组，或包含 cookies 数组的 JSON 文件。'
  );
}

export function parseCookieImportContent(content: string): CookiesSetDetails[] {
  let parsedPayload: unknown;

  try {
    parsedPayload = JSON.parse(content);
  } catch (error) {
    throw new AppError('COOKIE_IMPORT_INVALID_JSON', 'Cookie 文件不是合法 JSON。', String(error));
  }

  const rawCookies = extractCookies(parsedPayload);

  if (rawCookies.length === 0) {
    throw new AppError('COOKIE_IMPORT_EMPTY', 'Cookie 文件中没有可导入的 Cookie。');
  }

  return rawCookies.map((cookie, index) => normalizeCookie(cookie, index));
}
