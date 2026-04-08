import { describe, expect, it } from 'vitest';
import { resolveUserDataDir } from '../../src/main/app/paths.js';

describe('resolveUserDataDir', () => {
  it('stores app data in a hidden directory under the home folder', () => {
    expect(resolveUserDataDir('User Switcher', '/Users/demo')).toBe('/Users/demo/.user-switcher');
  });
});
