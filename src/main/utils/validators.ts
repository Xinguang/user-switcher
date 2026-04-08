import { AppError } from './errors.js';

export function normalizeAccountName(value: string): string {
  return value.trim();
}

export function normalizeAccountGroup(value: string): string {
  return value.trim();
}

export function normalizeUrl(value: string): string {
  return value.trim();
}

export function validateAccountName(value: string): string {
  const normalized = normalizeAccountName(value);

  if (!normalized) {
    throw new AppError('VALIDATION_NAME_REQUIRED', '账号名称不能为空。');
  }

  return normalized;
}

export function validateAccountGroup(value: string): string {
  const normalized = normalizeAccountGroup(value);

  if (normalized.length > 40) {
    throw new AppError('VALIDATION_GROUP_TOO_LONG', '分组名称不能超过 40 个字符。');
  }

  return normalized;
}

export function validateAccountUrl(value: string): string {
  const normalized = normalizeUrl(value);

  if (!normalized) {
    throw new AppError('VALIDATION_URL_REQUIRED', '目标网址不能为空。');
  }

  let parsed: URL;

  try {
    parsed = new URL(normalized);
  } catch (error) {
    throw new AppError('VALIDATION_URL_INVALID', '请输入合法的 URL。', String(error));
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AppError('VALIDATION_URL_PROTOCOL', '仅支持 http:// 或 https:// 协议。');
  }

  return parsed.toString();
}
