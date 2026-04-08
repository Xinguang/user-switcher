import { app, BrowserWindow, dialog, type DownloadItem, type WebContents } from 'electron';
import { join } from 'node:path';
import type { AccountRepository } from '../repositories/accountRepository.js';
import type { Logger } from '../utils/logger.js';
import { AppError } from '../utils/errors.js';
import { deriveSuggestedVideoFileName, isLikelyVideoUrl } from '../utils/videoDownload.js';

export interface SaveVideoPayload {
  accountId: string;
  title: string;
  pageUrl: string;
  videoUrl: string;
}

export class VideoDownloadService {
  public constructor(
    private readonly repository: AccountRepository,
    private readonly logger: Logger
  ) {}

  public async saveVideo(payload: SaveVideoPayload, webContents: WebContents): Promise<{
    saved: boolean;
    cancelled: boolean;
    filePath?: string;
  }> {
    if (!isLikelyVideoUrl(payload.videoUrl)) {
      throw new AppError('VIDEO_URL_UNSUPPORTED', '当前视频链接不支持直接保存。');
    }

    const account = await this.repository.getById(payload.accountId);

    if (!account) {
      throw new AppError('ACCOUNT_NOT_FOUND', '账号不存在。');
    }

    const ownerWindow = BrowserWindow.fromWebContents(webContents) ?? undefined;
    const saveDialogOptions = {
      title: '保存视频到本地',
      defaultPath: join(app.getPath('downloads'), deriveSuggestedVideoFileName(payload.videoUrl))
    };
    const saveResult = ownerWindow
      ? await dialog.showSaveDialog(ownerWindow, saveDialogOptions)
      : await dialog.showSaveDialog(saveDialogOptions);

    if (saveResult.canceled || !saveResult.filePath) {
      await this.logger.info('VideoDownloadService', 'saveCanceled', '用户取消视频保存。', payload.accountId);
      return {
        saved: false,
        cancelled: true
      };
    }

    try {
      await this.downloadVideo(webContents, payload.videoUrl, saveResult.filePath);
      await this.logger.info(
        'VideoDownloadService',
        'downloadCompleted',
        `视频已保存到 ${saveResult.filePath}。`,
        payload.accountId
      );
      return {
        saved: true,
        cancelled: false,
        filePath: saveResult.filePath
      };
    } catch (error) {
      await this.logger.error('VideoDownloadService', 'downloadFailed', '视频保存失败。', payload.accountId, error);
      const errorDialogOptions = {
        type: 'error' as const,
        title: '保存视频失败',
        message: '视频保存失败。',
        detail: error instanceof Error ? error.message : String(error ?? '')
      };
      if (ownerWindow) {
        await dialog.showMessageBox(ownerWindow, errorDialogOptions);
      } else {
        await dialog.showMessageBox(errorDialogOptions);
      }
      throw error;
    }
  }

  private async downloadVideo(webContents: WebContents, videoUrl: string, savePath: string): Promise<void> {
    const targetSession = webContents.session;

    return new Promise<void>((resolve, reject) => {
      let settled = false;

      const cleanup = () => {
        targetSession.removeListener('will-download', handleWillDownload);
      };

      const rejectOnce = (error: unknown) => {
        if (settled) {
          return;
        }

        settled = true;
        cleanup();
        reject(error);
      };

      const resolveOnce = () => {
        if (settled) {
          return;
        }

        settled = true;
        cleanup();
        resolve();
      };

      const matchesDownload = (item: DownloadItem, itemWebContents: WebContents): boolean => {
        if (itemWebContents.id !== webContents.id) {
          return false;
        }

        const urlChain = item.getURLChain();
        return item.getURL() === videoUrl || urlChain.includes(videoUrl);
      };

      const handleWillDownload = (
        _event: Electron.Event,
        item: DownloadItem,
        itemWebContents: WebContents
      ) => {
        if (!matchesDownload(item, itemWebContents)) {
          return;
        }

        item.setSavePath(savePath);
        item.once('done', (_doneEvent, state) => {
          if (state === 'completed') {
            resolveOnce();
            return;
          }

          rejectOnce(new AppError('VIDEO_DOWNLOAD_FAILED', `下载状态异常：${state}`));
        });
      };

      targetSession.on('will-download', handleWillDownload);

      try {
        webContents.downloadURL(videoUrl);
      } catch (error) {
        rejectOnce(error);
      }
    });
  }
}
