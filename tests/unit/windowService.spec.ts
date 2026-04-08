import { describe, expect, it, vi } from 'vitest';
import type { Account } from '../../src/shared/types/account.js';
import { WindowService } from '../../src/main/services/windowService.js';

class FakeWindow {
  public readonly id: number;

  private destroyed = false;
  private readyListener?: () => void;
  private closedListener?: () => void;
  private readonly shouldFail: boolean;
  public focus = vi.fn();
  public show = vi.fn();
  public close = vi.fn(() => {
    this.destroyed = true;
    this.closedListener?.();
  });

  public constructor(id: number, shouldFail = false) {
    this.id = id;
    this.shouldFail = shouldFail;
  }

  public isDestroyed(): boolean {
    return this.destroyed;
  }

  public once(_event: 'ready-to-show', listener: () => void): this {
    this.readyListener = listener;
    return this;
  }

  public on(_event: 'closed', listener: () => void): this {
    this.closedListener = listener;
    return this;
  }

  public async loadURL(): Promise<void> {
    if (this.shouldFail) {
      throw new Error('load failed');
    }

    this.readyListener?.();
  }
}

function createAccount(id: string): Account {
  const now = new Date().toISOString();
  return {
    id,
    name: 'Alpha',
    group: '',
    url: 'https://example.com',
    partition: `persist:account_${id}`,
    createdAt: now,
    updatedAt: now,
    status: 'ready'
  };
}

describe('WindowService', () => {
  it('reuses an existing window for the same account', async () => {
    const firstWindow = new FakeWindow(1);
    const createWindow = vi.fn(() => firstWindow);
    const onClosed = vi.fn(async () => {});
    const logger = { info: vi.fn(async () => {}), error: vi.fn(async () => {}) };
    const service = new WindowService(createWindow as never, logger as never, onClosed);

    const firstResult = await service.open(createAccount('a1'));
    const secondResult = await service.open(createAccount('a1'));

    expect(firstResult.reusedExistingWindow).toBe(false);
    expect(secondResult.reusedExistingWindow).toBe(true);
    expect(firstWindow.focus).toHaveBeenCalledTimes(1);
    expect(createWindow).toHaveBeenCalledTimes(1);
  });

  it('cleans the registry and notifies on close', async () => {
    const firstWindow = new FakeWindow(1);
    const onClosed = vi.fn(async () => {});
    const logger = { info: vi.fn(async () => {}), error: vi.fn(async () => {}) };
    const service = new WindowService((() => firstWindow) as never, logger as never, onClosed);

    await service.open(createAccount('a1'));
    await service.close('a1');

    expect(service.isOpen('a1')).toBe(false);
    expect(onClosed).toHaveBeenCalledWith('a1');
  });

  it('rolls back cleanly when window loading fails', async () => {
    const brokenWindow = new FakeWindow(1, true);
    const onClosed = vi.fn(async () => {});
    const logger = { info: vi.fn(async () => {}), error: vi.fn(async () => {}) };
    const service = new WindowService((() => brokenWindow) as never, logger as never, onClosed);

    await expect(service.open(createAccount('a1'))).rejects.toThrowError('load failed');
    expect(onClosed).not.toHaveBeenCalled();
    expect(service.isOpen('a1')).toBe(false);
  });

  it('opens an additional window when explicitly requested', async () => {
    const firstWindow = new FakeWindow(1);
    const secondWindow = new FakeWindow(2);
    const createWindow = vi
      .fn<() => FakeWindow>()
      .mockImplementationOnce(() => firstWindow)
      .mockImplementationOnce(() => secondWindow);
    const onClosed = vi.fn(async () => {});
    const logger = { info: vi.fn(async () => {}), error: vi.fn(async () => {}) };
    const service = new WindowService(createWindow as never, logger as never, onClosed);

    const firstResult = await service.open(createAccount('a1'));
    const secondResult = await service.open(createAccount('a1'), { forceNewWindow: true });

    expect(firstResult.reusedExistingWindow).toBe(false);
    expect(secondResult.reusedExistingWindow).toBe(false);
    expect(createWindow).toHaveBeenCalledTimes(2);
    expect(service.getRegistrySnapshot()).toHaveLength(2);
  });
});
