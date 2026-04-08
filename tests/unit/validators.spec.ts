import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/main/utils/errors.js';
import { validateAccountGroup, validateAccountName, validateAccountUrl } from '../../src/main/utils/validators.js';

describe('validators', () => {
  it('validates and normalizes account names', () => {
    expect(validateAccountName('  Alpha  ')).toBe('Alpha');
  });

  it('rejects empty account names', () => {
    expect(() => validateAccountName('   ')).toThrowError(AppError);
  });

  it('validates account groups', () => {
    expect(validateAccountGroup('  客户 A  ')).toBe('客户 A');
    expect(() => validateAccountGroup('x'.repeat(41))).toThrowError(AppError);
  });

  it('accepts legal http/https urls', () => {
    expect(validateAccountUrl(' https://example.com/path ')).toBe('https://example.com/path');
    expect(validateAccountUrl('http://localhost:3000')).toBe('http://localhost:3000/');
  });

  it('rejects illegal urls and protocols', () => {
    expect(() => validateAccountUrl('not-a-url')).toThrowError(AppError);
    expect(() => validateAccountUrl('file:///tmp/test')).toThrowError(AppError);
  });
});
