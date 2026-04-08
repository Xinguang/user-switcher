import type { AppPaths } from '../app/paths.js';
import { ensureDirectory, ensureFile } from '../utils/file.js';

export class ConfigService {
  public constructor(private readonly paths: AppPaths) {}

  public async initialize(): Promise<void> {
    await ensureDirectory(this.paths.baseDir);
    await ensureDirectory(this.paths.configDir);
    await ensureDirectory(this.paths.logsDir);
    await ensureDirectory(this.paths.tempDir);
    await ensureFile(
      this.paths.accountsFile,
      JSON.stringify(
        {
          version: '1',
          accounts: []
        },
        null,
        2
      )
    );
  }
}
