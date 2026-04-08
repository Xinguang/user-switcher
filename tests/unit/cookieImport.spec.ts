import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/main/utils/errors.js';
import { parseCookieImportContent } from '../../src/main/utils/cookieImport.js';

describe('parseCookieImportContent', () => {
  it('parses a plain cookie array', () => {
    const cookies = parseCookieImportContent(
      JSON.stringify([
        {
          name: 'sid',
          value: 'abc',
          domain: '.example.com',
          path: '/',
          secure: true,
          httpOnly: true,
          sameSite: 'Lax'
        }
      ])
    );

    expect(cookies).toHaveLength(1);
    expect(cookies[0]?.url).toBe('https://example.com/');
    expect(cookies[0]?.sameSite).toBe('lax');
  });

  it('parses playwright storageState format', () => {
    const cookies = parseCookieImportContent(
      JSON.stringify({
        cookies: [
          {
            name: 'token',
            value: 'xyz',
            url: 'https://example.com/dashboard',
            secure: true
          }
        ]
      })
    );

    expect(cookies[0]?.url).toBe('https://example.com/dashboard');
    expect(cookies[0]?.name).toBe('token');
  });

  it('rejects invalid json or unsupported payloads', () => {
    expect(() => parseCookieImportContent('nope')).toThrowError(AppError);
    expect(() => parseCookieImportContent(JSON.stringify({ foo: [] }))).toThrowError(AppError);
  });
});
