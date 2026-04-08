import type { AccountCookiesResult } from '@shared/types/api.js';
import { useDialogScrollLock } from '../hooks/useDialogScrollLock.js';

interface CookieViewerDialogProps {
  open: boolean;
  loading: boolean;
  result: AccountCookiesResult | null;
  onClose: () => void;
  onRefresh: () => Promise<void>;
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

function formatSource(source: string): string {
  switch (source) {
    case 'keep_alive':
      return '后台保活刷新';
    case 'cookie_import':
      return '手动导入';
    case 'page_auto':
      return '打开页面自动获取';
    default:
      return '未知';
  }
}

export function CookieViewerDialog(props: CookieViewerDialogProps) {
  useDialogScrollLock(props.open);

  if (!props.open) {
    return null;
  }

  const cookies = props.result?.cookies ?? [];

  return (
    <div className="overlay" role="presentation">
      <div className="dialog-card cookie-viewer-dialog" role="dialog" aria-modal="true" aria-labelledby="cookie-viewer-title">
        <div className="keep-alive-header">
          <div>
            <p className="eyebrow">Cookie Inspector</p>
            <h2 id="cookie-viewer-title">{props.result ? `${props.result.accountName} 的 Cookies` : 'Cookies'}</h2>
          </div>
          <div className="dialog-actions">
            <button className="button secondary" type="button" onClick={() => void props.onRefresh()} disabled={props.loading}>
              {props.loading ? '刷新中...' : '重新读取'}
            </button>
            <button className="button ghost" type="button" onClick={props.onClose} disabled={props.loading}>
              关闭
            </button>
          </div>
        </div>

        <div className="keep-alive-summary">
          <div>
            <span>最近保活刷新</span>
            <strong>{formatDateTime(props.result?.lastKeepAliveRefreshedAt)}</strong>
          </div>
          <div>
            <span>本次读取时间</span>
            <strong>{formatDateTime(props.result?.fetchedAt)}</strong>
          </div>
          <div>
            <span>当前 Cookies</span>
            <strong>{cookies.length} 条</strong>
          </div>
        </div>

        <div className="cookie-table-wrap">
          <table className="cookie-table">
            <thead>
              <tr>
                <th>名称</th>
                <th>值</th>
                <th>域名 / 路径</th>
                <th>最后更新时间</th>
                <th>来源</th>
                <th>有效期</th>
              </tr>
            </thead>
            <tbody>
              {cookies.length ? (
                cookies.map((cookie) => (
                  <tr key={cookie.key}>
                    <td>{cookie.name}</td>
                    <td className="cookie-value">{cookie.value}</td>
                    <td className="cookie-domain">
                      <strong>{cookie.domain}</strong>
                      <span>{cookie.path}</span>
                    </td>
                    <td>{formatDateTime(cookie.lastUpdatedAt)}</td>
                    <td>{formatSource(cookie.lastUpdateSource)}</td>
                    <td>{cookie.session ? '会话级' : formatDateTime(cookie.expirationDate)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="cookie-empty">
                    {props.loading ? '正在读取 Cookies...' : '当前账号还没有可读取的 Cookies。'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
