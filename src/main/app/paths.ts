import { homedir } from 'node:os';
import { join } from 'node:path';

export interface AppPaths {
  baseDir: string;
  configDir: string;
  logsDir: string;
  tempDir: string;
  accountsFile: string;
}

export function resolveUserDataDir(appName: string, homeDir = homedir()): string {
  const normalizedName = appName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return join(homeDir, `.${normalizedName || 'app'}`);
}

export function resolveAppPaths(baseDir: string): AppPaths {
  const configDir = join(baseDir, 'config');
  const logsDir = join(baseDir, 'logs');
  const tempDir = join(baseDir, 'temp');

  return {
    baseDir,
    configDir,
    logsDir,
    tempDir,
    accountsFile: join(configDir, 'accounts.json')
  };
}
