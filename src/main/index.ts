import { app, BrowserWindow } from 'electron';
import { join } from 'node:path';
import { resolveUserDataDir } from './app/paths.js';
import { bootstrapApp } from './app/bootstrap.js';

const dataDir = process.env.USER_SWITCHER_DATA_DIR ?? resolveUserDataDir(app.getName());
app.setPath('userData', dataDir);
app.setPath('sessionData', join(dataDir, 'session'));

async function main(): Promise<void> {
  await app.whenReady();
  await bootstrapApp();

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await bootstrapApp();
    }
  });
}

void main();

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
