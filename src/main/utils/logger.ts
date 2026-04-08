import { appendFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ensureDirectory } from './file.js';

type LogLevel = 'INFO' | 'ERROR';

export class Logger {
  private readonly logsDir: string;

  public constructor(logsDir: string) {
    this.logsDir = logsDir;
  }

  public async info(module: string, action: string, message: string, accountId?: string): Promise<void> {
    await this.write('INFO', module, action, message, accountId);
  }

  public async error(
    module: string,
    action: string,
    message: string,
    accountId?: string,
    error?: unknown
  ): Promise<void> {
    const details = error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error ?? '');
    await this.write('ERROR', module, action, `${message}${details ? `\n${details}` : ''}`, accountId);
  }

  private async write(
    level: LogLevel,
    module: string,
    action: string,
    message: string,
    accountId?: string
  ): Promise<void> {
    const line = JSON.stringify({
      timestamp: new Date().toISOString(),
      level,
      module,
      action,
      accountId,
      message
    });

    const fileName = level === 'ERROR' ? 'error.log' : 'app.log';
    const filePath = join(this.logsDir, fileName);

    try {
      await ensureDirectory(this.logsDir);
      await appendFile(filePath, `${line}\n`, 'utf-8');
    } catch {
      // Logging failures must not crash the main flow.
    }
  }
}
