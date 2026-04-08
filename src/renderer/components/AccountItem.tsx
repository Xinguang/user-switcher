import type { Account } from '@shared/types/account.js';
import { StatusBadge } from './StatusBadge.js';

interface AccountItemProps {
  account: Account;
  isOpening: boolean;
  isOpeningNewWindow: boolean;
  isDeleting: boolean;
  onOpen: (accountId: string) => Promise<void>;
  onOpenNewWindow: (accountId: string) => Promise<void>;
  onConfigure: (account: Account) => void;
}

function formatDateTime(value?: string): string {
  if (!value) {
    return '未执行';
  }

  return new Intl.DateTimeFormat('zh-CN', {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(new Date(value));
}

export function AccountItem(props: AccountItemProps) {
  const { account } = props;
  const keepAliveEnabled = Boolean(account.keepAlive?.enabled);
  const keepAliveInterval = account.keepAlive?.intervalMinutes ?? 60;
  const lastRefreshTime = formatDateTime(account.keepAlive?.lastRefreshedAt);

  return (
    <article className="account-card" data-testid={`account-${account.id}`}>
      <div className="account-card-header">
        <div>
          <h3>{account.name}</h3>
          <p className="account-group-tag">{account.group || '未分组'}</p>
        </div>
        <StatusBadge status={account.status} />
      </div>
      <p className="account-url">{account.url}</p>
      <div className="account-meta-compact">
        <div className={`account-meta-pill${keepAliveEnabled ? ' active' : ''}`}>
          <span>后台刷新</span>
          <strong>{keepAliveEnabled ? '已开启' : '未开启'}</strong>
        </div>
        {keepAliveEnabled ? (
          <>
            <div className="account-meta-pill">
              <span>刷新间隔</span>
              <strong>每 {keepAliveInterval} 分钟</strong>
            </div>
            <div className="account-meta-pill">
              <span>最后刷新</span>
              <strong>{lastRefreshTime}</strong>
            </div>
          </>
        ) : null}
      </div>
      <div className="account-actions">
        <button
          className="button primary"
          type="button"
          onClick={() => {
            void props.onOpen(account.id);
          }}
          disabled={props.isOpening || props.isDeleting}
          data-testid={`open-account-${account.id}`}
        >
          {props.isOpening ? '打开中...' : account.status === 'window_open' ? '聚焦' : '打开'}
        </button>
        <button
          className="button secondary"
          type="button"
          onClick={() => {
            void props.onOpenNewWindow(account.id);
          }}
          disabled={props.isOpening || props.isOpeningNewWindow || props.isDeleting}
          data-testid={`open-account-new-window-${account.id}`}
        >
          {props.isOpeningNewWindow ? '新开中...' : '新窗口'}
        </button>
        <button
          className="button secondary"
          type="button"
          onClick={() => props.onConfigure(account)}
          disabled={props.isDeleting}
          data-testid={`open-settings-${account.id}`}
        >
          配置
        </button>
      </div>
    </article>
  );
}
