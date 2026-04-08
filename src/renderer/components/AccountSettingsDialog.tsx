import { useEffect, useState } from 'react';
import type { Account, AccountInput } from '@shared/types/account.js';
import { useDialogScrollLock } from '../hooks/useDialogScrollLock.js';

interface AccountSettingsDialogProps {
  open: boolean;
  account: Account | null;
  existingGroups?: string[];
  saving: boolean;
  deleting: boolean;
  openingNewWindow: boolean;
  importing: boolean;
  loadingCookies: boolean;
  keepAliveBusy: boolean;
  onClose: () => void;
  onSubmit: (input: AccountInput) => Promise<void>;
  onOpenNewWindow: (accountId: string) => Promise<void>;
  onImport: (accountId: string) => Promise<unknown>;
  onViewCookies: (account: Account) => void;
  onKeepAlive: (account: Account) => void;
  onDelete: (accountId: string) => Promise<void>;
}

function formatDateTime(value?: string): string {
  if (!value) {
    return '未记录';
  }

  return new Intl.DateTimeFormat('zh-CN', {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(new Date(value));
}

export function AccountSettingsDialog(props: AccountSettingsDialogProps) {
  const [name, setName] = useState(props.account?.name ?? '');
  const [group, setGroup] = useState(props.account?.group ?? '');
  const [url, setUrl] = useState(props.account?.url ?? '');
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [activeTab, setActiveTab] = useState<'basic' | 'tools' | 'danger'>('basic');

  useEffect(() => {
    if (!props.open || !props.account) {
      return;
    }

    setName(props.account.name);
    setGroup(props.account.group);
    setUrl(props.account.url);
    setError(null);
    setConfirmingDelete(false);
    setActiveTab('basic');
  }, [props.account, props.open]);

  useDialogScrollLock(props.open);

  if (!props.open || !props.account) {
    return null;
  }

  const busy = props.saving || props.deleting;
  const keepAliveStatus = props.account.keepAlive?.enabled
    ? `已开启 · 每 ${props.account.keepAlive.intervalMinutes} 分钟`
    : '未开启';

  return (
    <div className="overlay" role="presentation">
      <form
        className="dialog-card account-settings-dialog"
        onSubmit={(event) => {
          event.preventDefault();
          setError(null);

          void props.onSubmit({ name, group, url }).catch((submitError) => {
            setError(submitError instanceof Error ? submitError.message : '保存账号配置失败。');
          });
        }}
      >
        <div className="settings-header">
          <div>
            <p className="eyebrow">Account Settings</p>
            <h2>账号配置</h2>
          </div>
          <button className="button ghost" type="button" onClick={props.onClose} disabled={busy}>
            关闭
          </button>
        </div>

        <div className="settings-summary">
          <div>
            <span>当前账号</span>
            <strong>{props.account.name}</strong>
          </div>
          <div>
            <span>最近打开</span>
            <strong>{formatDateTime(props.account.lastOpenedAt)}</strong>
          </div>
          <div>
            <span>后台保活</span>
            <strong>{keepAliveStatus}</strong>
          </div>
        </div>

        <div className="settings-tabs" role="tablist" aria-label="账号配置标签页">
          <button
            className={`settings-tab${activeTab === 'basic' ? ' active' : ''}`}
            type="button"
            onClick={() => setActiveTab('basic')}
          >
            基础信息
          </button>
          <button
            className={`settings-tab${activeTab === 'tools' ? ' active' : ''}`}
            type="button"
            onClick={() => setActiveTab('tools')}
          >
            账号工具
          </button>
          <button
            className={`settings-tab${activeTab === 'danger' ? ' active' : ''}`}
            type="button"
            onClick={() => setActiveTab('danger')}
          >
            删除
          </button>
        </div>

        <div className="settings-body">
          {activeTab === 'basic' ? (
            <div className="settings-section">
              <div className="settings-section-header">
                <div>
                  <h3>基础信息</h3>
                  <p>修改账号名称、网址和分组。</p>
                </div>
              </div>

              <label className="field">
                <span>显示名称</span>
                <input
                  data-testid="settings-name-input"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="例如：Shopify 主号"
                  maxLength={80}
                  disabled={busy}
                />
              </label>

              <label className="field">
                <span>目标网址</span>
                <input
                  data-testid="settings-url-input"
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder="https://example.com"
                  disabled={busy}
                />
              </label>

              <label className="field">
                <span>分组</span>
                <input
                  data-testid="settings-group-input"
                  list="account-settings-group-suggestions"
                  value={group}
                  onChange={(event) => setGroup(event.target.value)}
                  placeholder="例如：工作 / 素材站 / 客户 A"
                  maxLength={40}
                  disabled={busy}
                />
              </label>

              <datalist id="account-settings-group-suggestions">
                {(props.existingGroups ?? []).map((item) => (
                  <option key={item} value={item} />
                ))}
              </datalist>

              {props.existingGroups?.length ? (
                <div className="group-suggestions">
                  <span>已有分组</span>
                  <div className="group-suggestion-list">
                    {props.existingGroups.map((item) => (
                      <button
                        key={item}
                        className={`group-suggestion-chip${group === item ? ' active' : ''}`}
                        type="button"
                        onClick={() => setGroup(item)}
                        disabled={busy}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="dialog-actions">
                <button className="button primary" type="submit" disabled={busy} data-testid="settings-save">
                  {props.saving ? '保存中...' : '保存修改'}
                </button>
              </div>
            </div>
          ) : null}

          {activeTab === 'tools' ? (
            <div className="settings-section">
              <div className="settings-section-header">
                <div>
                  <h3>账号工具</h3>
                  <p>导入 Cookies、查看 Cookies，或进入保活设置。</p>
                </div>
              </div>

              <div className="settings-action-grid">
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => {
                    void props.onOpenNewWindow(props.account!.id).catch((openError) => {
                      setError(openError instanceof Error ? openError.message : '新开窗口失败。');
                    });
                  }}
                  disabled={busy || props.openingNewWindow}
                  data-testid="settings-open-new-window"
                >
                  {props.openingNewWindow ? '新开中...' : '新窗口打开'}
                </button>
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => {
                    void props.onImport(props.account!.id).catch((importError) => {
                      setError(importError instanceof Error ? importError.message : '导入 Cookies 失败。');
                    });
                  }}
                  disabled={busy || props.importing}
                  data-testid="settings-import-cookies"
                >
                  {props.importing ? '导入中...' : '导入 Cookies'}
                </button>
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => props.onViewCookies(props.account!)}
                  disabled={busy || props.loadingCookies}
                  data-testid="settings-view-cookies"
                >
                  {props.loadingCookies ? '读取中...' : '查看 Cookies'}
                </button>
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => props.onKeepAlive(props.account!)}
                  disabled={busy || props.keepAliveBusy}
                  data-testid="settings-keep-alive"
                >
                  {props.keepAliveBusy ? '处理中...' : '保活设置'}
                </button>
              </div>
            </div>
          ) : null}

          {activeTab === 'danger' ? (
            <div className="settings-section settings-danger-zone">
              <div className="settings-section-header">
                <div>
                  <h3>危险操作</h3>
                  <p>删除后会同时清理账号元数据和持久化会话数据。</p>
                </div>
              </div>

              {confirmingDelete ? (
                <div className="settings-delete-confirm">
                  <p>确认删除「{props.account.name}」？这个操作不可恢复。</p>
                  <div className="dialog-actions">
                    <button
                      className="button ghost"
                      type="button"
                      onClick={() => setConfirmingDelete(false)}
                      disabled={props.deleting}
                    >
                      取消
                    </button>
                    <button
                      className="button danger"
                      type="button"
                      onClick={() => {
                        void props.onDelete(props.account!.id).catch((deleteError) => {
                          setError(deleteError instanceof Error ? deleteError.message : '删除账号失败。');
                        });
                      }}
                      disabled={props.deleting}
                      data-testid="settings-confirm-delete"
                    >
                      {props.deleting ? '删除中...' : '确认删除'}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  className="button danger"
                  type="button"
                  onClick={() => setConfirmingDelete(true)}
                  disabled={busy}
                  data-testid="settings-delete"
                >
                  删除账号容器
                </button>
              )}
            </div>
          ) : null}

          {error ? <p className="inline-error">{error}</p> : null}
        </div>
      </form>
    </div>
  );
}
