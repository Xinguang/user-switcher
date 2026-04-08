import { contextBridge, ipcRenderer } from 'electron';
import type { Account, AccountInput } from '../shared/types/account.js';
import type {
  AccountApi,
  AccountCookiesResult,
  ApiResult,
  CookieImportResult,
  KeepAliveDiscoveryResult,
  KeepAliveSettingsInput
} from '../shared/types/api.js';

const api: AccountApi = {
  listAccounts: () => ipcRenderer.invoke('accounts:list') as Promise<ApiResult<Account[]>>,
  createAccount: (input: AccountInput) =>
    ipcRenderer.invoke('accounts:create', input) as Promise<ApiResult<Account[]>>,
  updateAccount: (accountId: string, input: AccountInput) =>
    ipcRenderer.invoke('accounts:update', accountId, input) as Promise<ApiResult<Account[]>>,
  deleteAccount: (accountId: string) =>
    ipcRenderer.invoke('accounts:delete', accountId) as Promise<ApiResult<Account[]>>,
  openAccount: (accountId: string) =>
    ipcRenderer.invoke('accounts:open', accountId) as Promise<ApiResult<Account[]>>,
  openAccountInNewWindow: (accountId: string) =>
    ipcRenderer.invoke('accounts:open-new-window', accountId) as Promise<ApiResult<Account[]>>,
  importCookies: (accountId: string) =>
    ipcRenderer.invoke('accounts:import-cookies', accountId) as Promise<ApiResult<CookieImportResult>>,
  listAccountCookies: (accountId: string) =>
    ipcRenderer.invoke('accounts:cookies:list', accountId) as Promise<ApiResult<AccountCookiesResult>>,
  discoverKeepAliveCandidates: (accountId: string) =>
    ipcRenderer.invoke('accounts:keep-alive:discover', accountId) as Promise<ApiResult<KeepAliveDiscoveryResult>>,
  saveKeepAliveSettings: (accountId: string, input: KeepAliveSettingsInput) =>
    ipcRenderer.invoke('accounts:keep-alive:save', accountId, input) as Promise<ApiResult<Account[]>>,
  runKeepAliveNow: (accountId: string) =>
    ipcRenderer.invoke('accounts:keep-alive:run', accountId) as Promise<ApiResult<Account[]>>,
  onAccountsChanged: (listener: (accounts: Account[]) => void) => {
    const wrappedListener = (_event: unknown, accounts: Account[]) => {
      listener(accounts);
    };

    ipcRenderer.on('accounts:changed', wrappedListener);
    return () => {
      ipcRenderer.removeListener('accounts:changed', wrappedListener);
    };
  }
};

contextBridge.exposeInMainWorld('userSwitcher', api);

function getArgumentValue(name: string): string | undefined {
  const prefix = `${name}=`;

  for (const argument of process.argv) {
    if (argument === name) {
      return 'true';
    }

    if (argument.startsWith(prefix)) {
      return argument.slice(prefix.length);
    }
  }

  return undefined;
}

function isVisibleVideoElement(video: HTMLVideoElement): boolean {
  const rect = video.getBoundingClientRect();
  return rect.width > 120 && rect.height > 80 && rect.bottom > 0 && rect.right > 0;
}

function collectVideosFromRoot(root: ParentNode): HTMLVideoElement[] {
  const videos = new Set<HTMLVideoElement>();

  if ('querySelectorAll' in root) {
    for (const video of root.querySelectorAll('video')) {
      videos.add(video);
    }

    for (const element of root.querySelectorAll('*')) {
      if (element instanceof HTMLElement && element.shadowRoot) {
        for (const video of collectVideosFromRoot(element.shadowRoot)) {
          videos.add(video);
        }
      }
    }
  }

  return [...videos];
}

function collectVideoUrl(video: HTMLVideoElement): string | undefined {
  const candidates = [
    video.currentSrc,
    video.src,
    ...Array.from(video.querySelectorAll('source')).map((source) => source.src)
  ];

  return candidates.find((candidate) => candidate.startsWith('https://') || candidate.startsWith('http://'));
}

function setupAccountWindowVideoDetection(accountId: string): void {
  const overlayRoot = document.createElement('div');
  const previewMask = document.createElement('div');
  const controlsByVideo = new WeakMap<HTMLVideoElement, HTMLDivElement>();
  const observedVideos = new WeakSet<HTMLVideoElement>();
  const trackedVideos = new Set<HTMLVideoElement>();
  let rafId = 0;

  Object.assign(overlayRoot.style, {
    position: 'fixed',
    inset: '0',
    pointerEvents: 'none',
    zIndex: '2147483646'
  });

  Object.assign(previewMask.style, {
    position: 'fixed',
    inset: '0',
    display: 'none',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '24px',
    background: 'rgba(13, 18, 24, 0.72)',
    backdropFilter: 'blur(10px)',
    pointerEvents: 'auto',
    zIndex: '2147483647'
  });

  const toast = document.createElement('div');
  Object.assign(toast.style, {
    position: 'fixed',
    right: '24px',
    bottom: '24px',
    maxWidth: '360px',
    padding: '12px 16px',
    borderRadius: '14px',
    background: 'rgba(16, 22, 28, 0.92)',
    color: '#f4f8fb',
    fontSize: '14px',
    lineHeight: '1.45',
    letterSpacing: '0.01em',
    boxShadow: '0 18px 48px rgba(0, 0, 0, 0.28)',
    opacity: '0',
    transform: 'translateY(12px)',
    transition: 'opacity 180ms ease, transform 180ms ease',
    pointerEvents: 'none',
    zIndex: '2147483647'
  });

  let toastTimer = 0;
  let periodicScanTimer = 0;

  const showToast = (message: string) => {
    toast.textContent = message;
    toast.style.opacity = '1';
    toast.style.transform = 'translateY(0)';

    if (toastTimer) {
      window.clearTimeout(toastTimer);
    }

    toastTimer = window.setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(12px)';
    }, 2600);
  };

  const schedulePositionUpdate = () => {
    if (rafId) {
      return;
    }

    rafId = window.requestAnimationFrame(() => {
      rafId = 0;
      cleanupDetachedVideos();

      for (const video of document.querySelectorAll('video')) {
        const controls = controlsByVideo.get(video);

        if (!controls) {
          continue;
        }

        const rect = video.getBoundingClientRect();
        const visible = isVisibleVideoElement(video);
        controls.style.display = visible ? 'flex' : 'none';

        if (!visible) {
          continue;
        }

        const top = Math.max(rect.top + 12, 12);
        const left = Math.max(rect.right - controls.offsetWidth - 12, 12);

        controls.style.top = `${top}px`;
        controls.style.left = `${left}px`;
      }
    });
  };

  const removeControls = (video: HTMLVideoElement) => {
    const controls = controlsByVideo.get(video);

    if (controls) {
      controls.remove();
    }

    trackedVideos.delete(video);
  };

  const cleanupDetachedVideos = () => {
    for (const video of trackedVideos) {
      if (!video.isConnected || !document.documentElement.contains(video)) {
        removeControls(video);
      }
    }
  };

  const collectCandidateVideos = (target: EventTarget | null): HTMLVideoElement[] => {
    if (!(target instanceof Element)) {
      return [];
    }

    const candidates = new Set<HTMLVideoElement>();
    const rootNode = target.getRootNode();

    if (target instanceof HTMLVideoElement) {
      candidates.add(target);
    }

    const closestVideo = target.closest('video');
    if (closestVideo instanceof HTMLVideoElement) {
      candidates.add(closestVideo);
    }

    for (const video of target.querySelectorAll('video')) {
      candidates.add(video);
    }

    const parent = target.parentElement;
    if (parent) {
      for (const video of parent.querySelectorAll('video')) {
        candidates.add(video);
      }
    }

    if (rootNode instanceof ShadowRoot) {
      for (const video of collectVideosFromRoot(rootNode)) {
        candidates.add(video);
      }
    }

    if (target instanceof HTMLElement && target.shadowRoot) {
      for (const video of collectVideosFromRoot(target.shadowRoot)) {
        candidates.add(video);
      }
    }

    return [...candidates];
  };

  const closePreview = () => {
    previewMask.innerHTML = '';
    previewMask.style.display = 'none';
  };

  const openPreview = (video: HTMLVideoElement, downloadUrl?: string) => {
    previewMask.innerHTML = '';
    previewMask.style.display = 'flex';

    const card = document.createElement('div');
    Object.assign(card.style, {
      width: 'min(100%, 960px)',
      maxHeight: '100%',
      display: 'grid',
      gap: '16px',
      padding: '18px',
      borderRadius: '22px',
      background: 'linear-gradient(180deg, rgba(248, 242, 232, 0.98), rgba(255, 252, 247, 0.96))',
      boxShadow: '0 28px 80px rgba(0, 0, 0, 0.34)'
    });

    const header = document.createElement('div');
    Object.assign(header.style, {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: '12px'
    });

    const title = document.createElement('div');
    title.textContent = 'User Switcher 视频预览';
    Object.assign(title.style, {
      fontSize: '20px',
      fontWeight: '700',
      color: '#17212b'
    });

    const actions = document.createElement('div');
    Object.assign(actions.style, {
      display: 'flex',
      gap: '10px'
    });

    const previewVideo = document.createElement('video');
    previewVideo.controls = true;
    previewVideo.autoplay = true;
    previewVideo.muted = true;
    previewVideo.playsInline = true;
    previewVideo.src = video.currentSrc || video.src || downloadUrl || '';
    Object.assign(previewVideo.style, {
      width: '100%',
      maxHeight: '72vh',
      borderRadius: '18px',
      background: '#000'
    });

    const meta = document.createElement('div');
    meta.textContent = downloadUrl ? `下载链接：${downloadUrl}` : '当前视频流没有可直接保存的 HTTP 链接。';
    Object.assign(meta.style, {
      color: '#44515f',
      fontSize: '13px',
      wordBreak: 'break-all'
    });

    const makeButton = (label: string, kind: 'primary' | 'secondary') => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      Object.assign(button.style, {
        border: '0',
        borderRadius: '999px',
        padding: '10px 16px',
        fontSize: '14px',
        fontWeight: '700',
        cursor: 'pointer',
        color: kind === 'primary' ? '#fffaf3' : '#17212b',
        background: kind === 'primary' ? '#d66a1f' : 'rgba(23, 33, 43, 0.08)'
      });
      return button;
    };

    const closeButton = makeButton('关闭', 'secondary');
    closeButton.addEventListener('click', closePreview);

    const downloadButton = makeButton('下载到本地', 'primary');
    downloadButton.disabled = !downloadUrl;
    if (!downloadUrl) {
      downloadButton.style.opacity = '0.5';
      downloadButton.style.cursor = 'not-allowed';
    }

    downloadButton.addEventListener('click', async () => {
      if (!downloadUrl) {
        return;
      }

      try {
        const result = (await ipcRenderer.invoke('account-window:save-video', {
          accountId,
          title: document.title,
          pageUrl: window.location.href,
          videoUrl: downloadUrl
        })) as { saved: boolean; cancelled: boolean; filePath?: string };

        if (result.cancelled) {
          showToast('已取消保存视频。');
          return;
        }

        if (result.saved) {
          showToast(`视频已保存到本地：${result.filePath ?? ''}`);
        }
      } catch (error) {
        showToast(error instanceof Error ? error.message : '视频保存失败。');
      }
    });

    actions.append(closeButton, downloadButton);
    header.append(title, actions);
    card.append(header, previewVideo, meta);
    previewMask.append(card);
  };

  const createControls = (video: HTMLVideoElement) => {
    const controls = document.createElement('div');
    Object.assign(controls.style, {
      position: 'fixed',
      display: 'flex',
      gap: '8px',
      alignItems: 'center',
      padding: '8px',
      borderRadius: '999px',
      background: 'rgba(15, 25, 34, 0.82)',
      border: '1px solid rgba(242, 149, 58, 0.85)',
      boxShadow: '0 14px 34px rgba(0, 0, 0, 0.25)',
      pointerEvents: 'auto',
      backdropFilter: 'blur(10px)'
    });

    const badge = document.createElement('span');
    badge.textContent = 'User Switcher';
    Object.assign(badge.style, {
      padding: '6px 10px',
      borderRadius: '999px',
      background: '#1b8b64',
      color: '#f7fff9',
      fontSize: '12px',
      fontWeight: '700',
      letterSpacing: '0.03em'
    });

    const makeActionButton = (label: string, accent: string) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      Object.assign(button.style, {
        border: '0',
        borderRadius: '999px',
        padding: '8px 12px',
        background: accent,
        color: '#fffaf4',
        fontSize: '13px',
        fontWeight: '700',
        cursor: 'pointer'
      });
      return button;
    };

    const previewButton = makeActionButton('预览', '#255d9b');
    const downloadButton = makeActionButton('下载', '#d66a1f');

    previewButton.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      openPreview(video, collectVideoUrl(video));
    });

    downloadButton.addEventListener('click', async (event) => {
      event.preventDefault();
      event.stopPropagation();
      const videoUrl = collectVideoUrl(video);

      if (!videoUrl) {
        showToast('当前视频流没有可直接保存的链接。');
        return;
      }

      try {
        const result = (await ipcRenderer.invoke('account-window:save-video', {
          accountId,
          title: document.title,
          pageUrl: window.location.href,
          videoUrl
        })) as { saved: boolean; cancelled: boolean; filePath?: string };

        if (result.cancelled) {
          showToast('已取消保存视频。');
          return;
        }

        if (result.saved) {
          showToast(`视频已保存到本地：${result.filePath ?? ''}`);
        }
      } catch (error) {
        showToast(error instanceof Error ? error.message : '视频保存失败。');
      }
    });

    controls.append(badge, previewButton, downloadButton);
    controlsByVideo.set(video, controls);
    overlayRoot.append(controls);
    return controls;
  };

  const syncControlsForVideo = (video: HTMLVideoElement) => {
    const controls = controlsByVideo.get(video) ?? createControls(video);
    const downloadable = Boolean(collectVideoUrl(video));
    const downloadButton = controls.children.item(2) as HTMLButtonElement | null;

    if (downloadButton) {
      downloadButton.disabled = !downloadable;
      downloadButton.style.opacity = downloadable ? '1' : '0.5';
      downloadButton.style.cursor = downloadable ? 'pointer' : 'not-allowed';
    }

    schedulePositionUpdate();
  };

  const attachVideo = (video: HTMLVideoElement) => {
    trackedVideos.add(video);

    if (observedVideos.has(video)) {
      syncControlsForVideo(video);
      return;
    }

    observedVideos.add(video);

    const sync = () => {
      syncControlsForVideo(video);
    };

    video.addEventListener('loadedmetadata', sync);
    video.addEventListener('loadeddata', sync);
    video.addEventListener('play', sync);
    video.addEventListener('pause', sync);
    video.addEventListener('emptied', sync);
    video.addEventListener('mouseenter', sync);
    video.addEventListener('mouseover', sync);
    video.addEventListener('click', sync);
    sync();
  };

  const scanPage = () => {
    cleanupDetachedVideos();

    for (const video of collectVideosFromRoot(document)) {
      attachVideo(video);
    }

    schedulePositionUpdate();
  };

  const inspectInteractionTarget = (target: EventTarget | null) => {
    for (const video of collectCandidateVideos(target)) {
      attachVideo(video);
    }

    schedulePositionUpdate();
  };

  const observer = new MutationObserver(() => {
    scanPage();
  });

  const start = () => {
    document.documentElement.append(overlayRoot, previewMask, toast);
    scanPage();
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['src', 'style', 'class', 'poster']
    });
    window.addEventListener('scroll', schedulePositionUpdate, true);
    window.addEventListener('resize', schedulePositionUpdate);
    document.addEventListener(
      'mouseover',
      (event) => {
        inspectInteractionTarget(event.target);
      },
      true
    );
    document.addEventListener(
      'mousemove',
      (event) => {
        inspectInteractionTarget(event.target);
      },
      true
    );
    document.addEventListener(
      'click',
      (event) => {
        inspectInteractionTarget(event.target);
      },
      true
    );
    document.addEventListener(
      'play',
      (event) => {
        inspectInteractionTarget(event.target);
      },
      true
    );
    periodicScanTimer = window.setInterval(() => {
      scanPage();
    }, 1200);
    previewMask.addEventListener('click', (event) => {
      if (event.target === previewMask) {
        closePreview();
      }
    });
    window.addEventListener('beforeunload', () => {
      if (periodicScanTimer) {
        window.clearInterval(periodicScanTimer);
      }
    });
  };

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
}

if (getArgumentValue('--window-role') === 'account') {
  const accountId = getArgumentValue('--account-id');

  if (accountId) {
    setupAccountWindowVideoDetection(accountId);
  }
}
