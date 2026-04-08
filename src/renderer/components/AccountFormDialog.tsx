import { useEffect, useState } from 'react';
import type { AccountInput } from '@shared/types/account.js';
import { useDialogScrollLock } from '../hooks/useDialogScrollLock.js';

interface AccountFormDialogProps {
  open: boolean;
  title: string;
  submitLabel: string;
  loading: boolean;
  initialValue?: AccountInput;
  existingGroups?: string[];
  onClose: () => void;
  onSubmit: (input: AccountInput) => Promise<void>;
}

export function AccountFormDialog(props: AccountFormDialogProps) {
  const [name, setName] = useState(props.initialValue?.name ?? '');
  const [group, setGroup] = useState(props.initialValue?.group ?? '');
  const [url, setUrl] = useState(props.initialValue?.url ?? '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!props.open) {
      return;
    }

    setName(props.initialValue?.name ?? '');
    setGroup(props.initialValue?.group ?? '');
    setUrl(props.initialValue?.url ?? '');
    setError(null);
  }, [props.initialValue, props.open]);

  useDialogScrollLock(props.open);

  if (!props.open) {
    return null;
  }

  return (
    <div className="overlay" role="presentation">
      <form
        className="dialog-card"
        onSubmit={(event) => {
          event.preventDefault();
          setError(null);

          void props.onSubmit({ name, group, url }).catch((submitError) => {
            setError(submitError instanceof Error ? submitError.message : '提交失败。');
          });
        }}
      >
        <h2>{props.title}</h2>
        <label className="field">
          <span>显示名称</span>
          <input
            data-testid="account-name-input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="例如：Shopify 主号"
            maxLength={80}
            disabled={props.loading}
          />
        </label>
        <label className="field">
          <span>目标网址</span>
          <input
            data-testid="account-url-input"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://example.com"
            disabled={props.loading}
          />
        </label>
        <label className="field">
          <span>分组</span>
          <input
            data-testid="account-group-input"
            list="account-group-suggestions"
            value={group}
            onChange={(event) => setGroup(event.target.value)}
            placeholder="例如：工作 / 素材站 / 客户 A"
            maxLength={40}
            disabled={props.loading}
          />
        </label>
        <datalist id="account-group-suggestions">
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
                  disabled={props.loading}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {error ? <p className="inline-error">{error}</p> : null}
        <div className="dialog-actions">
          <button className="button ghost" type="button" onClick={props.onClose} disabled={props.loading}>
            取消
          </button>
          <button className="button primary" type="submit" disabled={props.loading} data-testid="account-submit">
            {props.loading ? '处理中...' : props.submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
