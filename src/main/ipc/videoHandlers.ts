import { ipcMain } from 'electron';
import type { VideoDownloadService } from '../services/videoDownloadService.js';

interface SaveVideoMessage {
  accountId: string;
  title: string;
  pageUrl: string;
  videoUrl: string;
}

export function registerVideoHandlers(videoDownloadService: VideoDownloadService): void {
  ipcMain.handle('account-window:save-video', async (event, payload: SaveVideoMessage) => {
    return videoDownloadService.saveVideo(payload, event.sender);
  });
}
