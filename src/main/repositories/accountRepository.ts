import type { Account, AppConfig } from '../../shared/types/account.js';
import type { Logger } from '../utils/logger.js';
import { atomicWriteJson, copyFileSafely, readTextFile } from '../utils/file.js';
import { AppError } from '../utils/errors.js';

const DEFAULT_CONFIG: AppConfig = {
  version: '1',
  accounts: []
};

export class AccountRepository {
  public constructor(
    private readonly accountsFile: string,
    private readonly logger: Logger
  ) {}

  public async list(): Promise<Account[]> {
    const config = await this.readConfig();
    return [...config.accounts];
  }

  public async getById(accountId: string): Promise<Account | undefined> {
    const accounts = await this.list();
    return accounts.find((account) => account.id === accountId);
  }

  public async saveAll(accounts: Account[]): Promise<Account[]> {
    const config: AppConfig = {
      version: '1',
      accounts
    };

    await atomicWriteJson(this.accountsFile, config);
    return [...accounts];
  }

  public async create(account: Account): Promise<Account[]> {
    const accounts = await this.list();

    if (accounts.some((item) => item.id === account.id)) {
      throw new AppError('ACCOUNT_ID_EXISTS', '账号 ID 已存在。');
    }

    accounts.push(account);
    return this.saveAll(accounts);
  }

  public async update(accountId: string, updater: (account: Account) => Account): Promise<Account[]> {
    const accounts = await this.list();
    const index = accounts.findIndex((account) => account.id === accountId);

    if (index < 0) {
      throw new AppError('ACCOUNT_NOT_FOUND', '账号不存在。');
    }

    const nextAccounts = [...accounts];
    const currentAccount = nextAccounts[index];

    if (!currentAccount) {
      throw new AppError('ACCOUNT_NOT_FOUND', '账号不存在。');
    }

    nextAccounts[index] = updater(currentAccount);
    return this.saveAll(nextAccounts);
  }

  public async delete(accountId: string): Promise<Account[]> {
    const accounts = await this.list();

    if (!accounts.some((account) => account.id === accountId)) {
      throw new AppError('ACCOUNT_NOT_FOUND', '账号不存在。');
    }

    return this.saveAll(accounts.filter((account) => account.id !== accountId));
  }

  private async readConfig(): Promise<AppConfig> {
    try {
      const content = await readTextFile(this.accountsFile);
      const parsed = JSON.parse(content) as Partial<AppConfig>;

      if (!Array.isArray(parsed.accounts)) {
        throw new Error('Invalid config schema');
      }

      return {
        version: typeof parsed.version === 'string' ? parsed.version : '1',
        accounts: parsed.accounts
      };
    } catch (error) {
      await this.handleCorruptedConfig(error);
      return DEFAULT_CONFIG;
    }
  }

  private async handleCorruptedConfig(error: unknown): Promise<void> {
    const brokenPath = `${this.accountsFile}.broken.${new Date().toISOString().replaceAll(':', '-')}.json`;

    await this.logger.error('AccountRepository', 'readConfig', '配置文件损坏，已执行恢复。', undefined, error);

    try {
      await copyFileSafely(this.accountsFile, brokenPath);
    } catch (backupError) {
      await this.logger.error(
        'AccountRepository',
        'backupBrokenConfig',
        '备份损坏配置失败。',
        undefined,
        backupError
      );
    }

    await atomicWriteJson(this.accountsFile, DEFAULT_CONFIG);
  }
}
