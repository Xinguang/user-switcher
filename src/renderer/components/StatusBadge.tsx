import type { AccountStatus } from '@shared/types/account.js';

const STATUS_LABELS: Record<AccountStatus, string> = {
  ready: '可用',
  window_open: '已打开',
  invalid: '可能失效',
  deleting: '删除中',
  error: '异常'
};

export function StatusBadge({ status }: { status: AccountStatus }) {
  return (
    <span className={`status-badge status-${status}`} data-testid={`status-${status}`}>
      {STATUS_LABELS[status]}
    </span>
  );
}
