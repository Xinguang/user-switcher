import { session } from 'electron';
import type { Account } from '../../shared/types/account.js';
import type { Logger } from '../utils/logger.js';

export class SessionService {
  public constructor(private readonly logger: Logger) {}

  public createPartition(accountId: string): string {
    return `persist:account_${accountId}`;
  }

  public getSession(account: Account) {
    return session.fromPartition(account.partition, { cache: true });
  }

  public async clearSessionData(account: Account): Promise<void> {
    const accountSession = this.getSession(account);

    await Promise.allSettled([
      accountSession.clearStorageData(),
      accountSession.clearCache(),
      accountSession.clearAuthCache(),
      accountSession.flushStorageData()
    ]);

    await this.logger.info('SessionService', 'clearSessionData', '账号会话数据已清理。', account.id);
  }
}
