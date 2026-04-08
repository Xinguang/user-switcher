import { app, BrowserWindow } from 'electron';
import { join } from 'node:path';

export function createMainWindow(): BrowserWindow {
  const browserWindow = new BrowserWindow({
    width: 1180,
    height: 840,
    minWidth: 960,
    minHeight: 720,
    title: 'User Switcher',
    backgroundColor: '#f4efe5',
    webPreferences: {
      preload: join(__dirname, '../../preload/index.js'),
      additionalArguments: ['--window-role=main'],
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true
    }
  });

  return browserWindow;
}

export async function loadMainWindow(window: BrowserWindow): Promise<void> {
  const devServerUrl = process.env.VITE_DEV_SERVER_URL;

  if (devServerUrl) {
    await window.loadURL(devServerUrl);
    window.webContents.openDevTools({ mode: 'detach' });
    return;
  }

  await window.loadFile(join(app.getAppPath(), 'dist', 'index.html'));
}
