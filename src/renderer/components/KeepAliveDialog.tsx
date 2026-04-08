import { useEffect, useState } from 'react';
import type { Account, KeepAliveCandidate } from '@shared/types/account.js';
import { useDialogScrollLock } from '../hooks/useDialogScrollLock.js';

interface KeepAliveDialogProps {
  open: boolean;
  account: Account | null;
  discovering: boolean;
  saving: boolean;
  running: boolean;
  onClose: () => void;
  onDiscover: (accountId: string) => Promise<unknown>;
  onSave: (
    accountId: string,
    input: {
      enabled: boolean;
      intervalMinutes: number;
      selectedCandidateId?: string;
    }
  ) => Promise<void>;
  onRunNow: (accountId: string) => Promise<void>;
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

function formatStatus(account: Account): string {
  switch (account.keepAlive?.lastRefreshStatus) {
    case 'running':
      return '执行中';
    case 'success':
      return '成功';
    case 'error':
      return '失败';
    default:
      return '未开始';
  }
}

function CandidateItem(props: {
  candidate: KeepAliveCandidate;
  selected: boolean;
  disabled: boolean;
  onSelect: (candidateId: string) => void;
}) {
  const { candidate } = props;

  return (
    <label className={`keep-alive-candidate${candidate.selectable ? '' : ' disabled'}`}>
      <input
        type="radio"
        name="keep-alive-candidate"
        checked={props.selected}
        disabled={props.disabled || !candidate.selectable}
        onChange={() => props.onSelect(candidate.id)}
      />
      <div>
        <strong>{candidate.url}</strong>
        <p>
          {candidate.method} · {candidate.resourceType} · 命中 {candidate.hits} 次
          {candidate.sameOrigin ? ' · 同源' : ' · 跨域'}
          {candidate.statusCode ? ` · ${candidate.statusCode}` : ''}
        </p>
      </div>
    </label>
  );
}

export function KeepAliveDialog(props: KeepAliveDialogProps) {
  const [enabled, setEnabled] = useState(false);
  const [intervalMinutes, setIntervalMinutes] = useState(60);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!props.open || !props.account) {
      return;
    }

    setEnabled(props.account.keepAlive?.enabled ?? false);
    setIntervalMinutes(props.account.keepAlive?.intervalMinutes ?? 60);
    setSelectedCandidateId(props.account.keepAlive?.selectedCandidateId);
    setError(null);
  }, [props.account, props.open]);

  useDialogScrollLock(props.open);

  if (!props.open || !props.account) {
    return null;
  }

  const keepAlive = props.account.keepAlive;
  const busy = props.discovering || props.saving || props.running;
  const activeTargetUrl = keepAlive?.selectedUrl ?? keepAlive?.lastSameOriginPageUrl ?? props.account.url;

  return (
    <div className="overlay" role="presentation">
      <form
        className="dialog-card keep-alive-dialog"
        onSubmit={(event) => {
          event.preventDefault();
          setError(null);

          void props
            .onSave(props.account!.id, {
              enabled,
              intervalMinutes,
              selectedCandidateId
            })
            .then(() => {
              if (!enabled) {
                props.onClose();
              }
            })
            .catch((submitError) => {
              setError(submitError instanceof Error ? submitError.message : '保存保活配置失败。');
            });
        }}
      >
        <div className="keep-alive-header">
          <div>
            <p className="eyebrow">Cookie Keep-Alive</p>
            <h2>后台保活设置</h2>
          </div>
          <button className="button ghost" type="button" onClick={props.onClose} disabled={busy}>
            关闭
          </button>
        </div>

        <p className="keep-alive-copy">
          点击抓取后会自动打开或聚焦账号页面，并在 20 秒内记录这个页面自己发出的刷新请求。你在那边正常悬停、播放、
          翻页或触发自动加载即可。
        </p>

        <div className="keep-alive-summary">
          <div>
            <span>最近刷新</span>
            <strong>{formatDateTime(keepAlive?.lastRefreshedAt)}</strong>
          </div>
          <div>
            <span>当前状态</span>
            <strong>{formatStatus(props.account)}</strong>
          </div>
          <div>
            <span>已选地址</span>
            <strong>{activeTargetUrl}</strong>
          </div>
        </div>

        {keepAlive?.lastRefreshMessage ? <p className="keep-alive-message">{keepAlive.lastRefreshMessage}</p> : null}

        <div className="keep-alive-toolbar">
          <button
            className="button secondary"
            type="button"
            onClick={() => {
              void props.onDiscover(props.account!.id).catch((discoverError) => {
                setError(discoverError instanceof Error ? discoverError.message : '抓取失败。');
              });
            }}
            disabled={busy}
            data-testid="discover-keep-alive"
          >
            {props.discovering ? '抓取中...' : '抓取候选地址'}
          </button>
          <button
            className="button secondary"
            type="button"
            onClick={() => {
              void props.onRunNow(props.account!.id).catch((runError) => {
                setError(runError instanceof Error ? runError.message : '立即刷新失败。');
              });
            }}
            disabled={busy || !keepAlive?.selectedCandidateId}
            data-testid="run-keep-alive-now"
          >
            {props.running ? '刷新中...' : '立即刷新一次'}
          </button>
        </div>

        <label className="checkbox-field">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
            disabled={props.saving}
          />
          <div>
            <strong>启用后台保活</strong>
            <p>应用在后台按间隔发起一次保活请求，尽量维持当前登录态。</p>
          </div>
        </label>

        <label className="field">
          <span>刷新间隔（分钟）</span>
          <input
            type="number"
            min={5}
            step={5}
            value={intervalMinutes}
            onChange={(event) => setIntervalMinutes(Number(event.target.value) || 60)}
            disabled={props.saving}
          />
        </label>

        <div className="keep-alive-candidate-list">
          {keepAlive?.candidates.length ? (
            keepAlive.candidates.map((candidate) => (
              <CandidateItem
                key={candidate.id}
                candidate={candidate}
                selected={candidate.id === selectedCandidateId}
                disabled={props.saving}
                onSelect={setSelectedCandidateId}
              />
            ))
          ) : (
            <p className="keep-alive-empty">还没有候选地址。先点“抓取候选地址”，再去账号页面触发自动刷新动作。</p>
          )}
        </div>

        {error ? <p className="inline-error">{error}</p> : null}

        <div className="dialog-actions">
          <button className="button ghost" type="button" onClick={props.onClose} disabled={props.saving}>
            取消
          </button>
          <button className="button primary" type="submit" disabled={props.saving} data-testid="save-keep-alive">
            {props.saving ? '保存中...' : '保存保活配置'}
          </button>
        </div>
      </form>
    </div>
  );
}
