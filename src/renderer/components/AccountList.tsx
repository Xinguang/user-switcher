import { useEffect, useState } from 'react';
import type { Account } from '@shared/types/account.js';
import { AccountItem } from './AccountItem.js';

interface AccountListProps {
  accounts: Account[];
  searchQuery: string;
  busyActionKind: string | null;
  busyAccountId?: string;
  onOpen: (accountId: string) => Promise<void>;
  onOpenNewWindow: (accountId: string) => Promise<void>;
  onConfigure: (account: Account) => void;
}

const ALL_GROUPS_TAB = '__all__';

export function AccountList(props: AccountListProps) {
  const [selectedGroup, setSelectedGroup] = useState<string>(ALL_GROUPS_TAB);
  const groups = [...new Set(props.accounts.map((account) => account.group || '未分组'))].sort((left, right) =>
    left.localeCompare(right, 'zh-CN')
  );

  useEffect(() => {
    if (selectedGroup === ALL_GROUPS_TAB) {
      return;
    }

    if (!groups.includes(selectedGroup)) {
      setSelectedGroup(ALL_GROUPS_TAB);
    }
  }, [groups, selectedGroup]);

  if (props.accounts.length === 0) {
    return (
      <section className="empty-state" data-testid="empty-state">
        <p className="eyebrow">No Containers Yet</p>
        <h2>还没有账号容器</h2>
        <p>添加后会为每个账号创建独立持久化 session partition，关闭窗口后下次仍可复用。</p>
      </section>
    );
  }

  const normalizedQuery = props.searchQuery.trim().toLowerCase();
  const visibleAccounts = props.accounts.filter((account) => {
    const groupName = account.group || '未分组';

    if (selectedGroup !== ALL_GROUPS_TAB && groupName !== selectedGroup) {
      return false;
    }

    if (!normalizedQuery) {
      return true;
    }

    return [account.name, groupName, account.url].some((value) => value.toLowerCase().includes(normalizedQuery));
  });

  const currentGroupCount =
    selectedGroup === ALL_GROUPS_TAB
      ? props.accounts.length
      : props.accounts.filter((account) => (account.group || '未分组') === selectedGroup).length;

  return (
    <div className="group-tabs-shell">
      <div className="group-tabs">
        <button
          className={`group-tab${selectedGroup === ALL_GROUPS_TAB ? ' active' : ''}`}
          type="button"
          onClick={() => setSelectedGroup(ALL_GROUPS_TAB)}
          data-testid="group-tab-all"
        >
          全部
          <span>{props.accounts.length}</span>
        </button>
        {groups.map((groupName) => (
          <button
            key={groupName}
            className={`group-tab${selectedGroup === groupName ? ' active' : ''}`}
            type="button"
            onClick={() => setSelectedGroup(groupName)}
            data-testid={`group-tab-${groupName}`}
          >
            {groupName}
            <span>{props.accounts.filter((account) => (account.group || '未分组') === groupName).length}</span>
          </button>
        ))}
      </div>

      <div className="group-tabs-header">
        <div>
          <p className="eyebrow">Current Group</p>
          <h3>{selectedGroup === ALL_GROUPS_TAB ? '全部账号' : selectedGroup}</h3>
        </div>
        <span className="group-count">
          {normalizedQuery ? `当前筛出 ${visibleAccounts.length} / ${currentGroupCount}` : `${currentGroupCount} 个账号`}
        </span>
      </div>

      {visibleAccounts.length === 0 ? (
        <section className="empty-state" data-testid="empty-state">
          <p className="eyebrow">No Results</p>
          <h2>当前分组下没有匹配账号</h2>
          <p>切换分组，或者按账号名称、分组、网址重新检索。</p>
        </section>
      ) : (
        <section className="account-grid">
          {visibleAccounts.map((account) => (
            <AccountItem
              key={account.id}
              account={account}
              isOpening={props.busyActionKind === 'opening' && props.busyAccountId === account.id}
              isOpeningNewWindow={props.busyActionKind === 'opening_new_window' && props.busyAccountId === account.id}
              isDeleting={props.busyActionKind === 'deleting' && props.busyAccountId === account.id}
              onOpen={props.onOpen}
              onOpenNewWindow={props.onOpenNewWindow}
              onConfigure={props.onConfigure}
            />
          ))}
        </section>
      )}
    </div>
  );
}
