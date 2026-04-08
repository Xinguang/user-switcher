import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it } from 'vitest';
import type { Account } from '../../src/shared/types/account.js';
import { resolveAppPaths } from '../../src/main/app/paths.js';
import { ConfigService } from '../../src/main/services/configService.js';
import { AccountRepository } from '../../src/main/repositories/accountRepository.js';
import { Logger } from '../../src/main/utils/logger.js';

const tempDirs: string[] = [];

async function setupRepository() {
  const baseDir = await mkdtemp(join(tmpdir(), 'user-switcher-repo-'));
  tempDirs.push(baseDir);
  const paths = resolveAppPaths(baseDir);
  const logger = new Logger(paths.logsDir);
  const configService = new ConfigService(paths);
  await configService.initialize();
  const repository = new AccountRepository(paths.accountsFile, logger);

  return { baseDir, paths, repository };
}

function createAccount(id: string): Account {
  const now = new Date().toISOString();
  return {
    id,
    name: `name-${id}`,
    group: '',
    url: 'https://example.com',
    partition: `persist:account_${id}`,
    createdAt: now,
    updatedAt: now,
    status: 'ready'
  };
}

afterEach(async () => {
  await Promise.all(tempDirs.map(async () => {}));
});

describe('AccountRepository', () => {
  it('creates, updates and deletes accounts', async () => {
    const { repository } = await setupRepository();
    await repository.create(createAccount('a1'));
    expect((await repository.list())).toHaveLength(1);

    await repository.update('a1', (account) => ({
      ...account,
      name: 'renamed'
    }));

    expect((await repository.getById('a1'))?.name).toBe('renamed');

    await repository.delete('a1');
    expect(await repository.list()).toHaveLength(0);
  });

  it('recovers from a corrupted config file by backing it up and resetting', async () => {
    const { paths, repository } = await setupRepository();
    await writeFile(paths.accountsFile, '{ invalid json', 'utf-8');

    const accounts = await repository.list();

    expect(accounts).toEqual([]);
    const content = JSON.parse(await readFile(paths.accountsFile, 'utf-8')) as { accounts: Account[] };
    expect(content.accounts).toEqual([]);

    const configEntries = await readdir(paths.configDir);
    expect(configEntries.some((entry) => entry.includes('.broken.'))).toBe(true);
  });
});
