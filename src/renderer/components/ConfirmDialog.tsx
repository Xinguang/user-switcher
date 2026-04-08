import { useDialogScrollLock } from '../hooks/useDialogScrollLock.js';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  loading: boolean;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}

export function ConfirmDialog(props: ConfirmDialogProps) {
  useDialogScrollLock(props.open);

  if (!props.open) {
    return null;
  }

  return (
    <div className="overlay" role="presentation">
      <div className="dialog-card" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
        <h2 id="confirm-title">{props.title}</h2>
        <p>{props.message}</p>
        <div className="dialog-actions">
          <button className="button ghost" type="button" onClick={props.onClose} disabled={props.loading}>
            取消
          </button>
          <button
            className="button danger"
            type="button"
            onClick={() => {
              void props.onConfirm();
            }}
            disabled={props.loading}
            data-testid="confirm-delete"
          >
            {props.loading ? '处理中...' : props.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
