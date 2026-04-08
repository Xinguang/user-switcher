import { dialog, session } from 'electron';
import { readFile } from 'node:fs/promises';
import type { Account } from '../../shared/types/account.js';
import type { CookieImportResult } from '../../shared/types/api.js';
import type { Logger } from '../utils/logger.js';
import { parseCookieImportContent } from '../utils/cookieImport.js';

export class SessionImportService {
  public constructor(private readonly logger: Logger) {}

  public async importFromFile(account: Account): Promise<Omit<CookieImportResult, 'accounts'>> {
    const selection = await dialog.showOpenDialog({
      title: `为 ${account.name} 导入 Cookies`,
      properties: ['openFile'],
      filters: [
        { name: 'JSON', extensions: ['json'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    });

    if (selection.canceled || selection.filePaths.length === 0) {
      return {
        importedCount: 0,
        cancelled: true
      };
    }

    const filePath = selection.filePaths[0];

    if (!filePath) {
      return {
        importedCount: 0,
        cancelled: true
      };
    }

    const content = await readFile(filePath, 'utf-8');
    const cookies = parseCookieImportContent(content);
    const accountSession = this.getSession(account);

    for (const cookie of cookies) {
      await accountSession.cookies.set(cookie);
    }

    await accountSession.flushStorageData();
    await this.logger.info(
      'SessionImportService',
      'importFromFile',
      `已导入 ${cookies.length} 条 Cookie。`,
      account.id
    );

    return {
      importedCount: cookies.length,
      sourceFile: filePath,
      cancelled: false
    };
  }

  public getSession(account: Account) {
    return session.fromPartition(account.partition, { cache: true });
  }
}
