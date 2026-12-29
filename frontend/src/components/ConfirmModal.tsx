import { useEffect, useRef } from 'react';
import { useBackButtonClose } from '../utils/backNavigation';
import { TuiPanel } from './TuiPanel';

interface ConfirmModalProps {
  open: boolean;
  title?: string;
  message: string;
  detail?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title = 'confirm',
  message,
  detail,
  confirmLabel = '[подтвердить]',
  cancelLabel = '[отмена]',
  danger = true,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;
  const onConfirmRef = useRef(onConfirm);
  onConfirmRef.current = onConfirm;

  useBackButtonClose(open, () => {
    if (!busy) onCancelRef.current();
  });

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (busy) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCancelRef.current();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        onConfirmRef.current();
      }
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, busy]);

  if (!open) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={message}
      onClick={() => {
        if (!busy) onCancel();
      }}
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <TuiPanel
          title={title}
          rightLabel={
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className="text-[#565f89] hover:text-[#f7768e] cursor-pointer disabled:opacity-45"
            >
              [×]
            </button>
          }
          active
        >
          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="text-xs text-[#c0caf5] leading-relaxed">{message}</div>
              {detail && <div className="text-[0.72rem] text-[#7982a9]">{detail}</div>}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#262b3d]">
              <button
                type="button"
                disabled={busy}
                onClick={onCancel}
                className="tui-btn text-xs"
              >
                {cancelLabel}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={onConfirm}
                className={`tui-btn text-xs font-semibold ${
                  danger ? 'tui-btn-danger' : 'tui-btn-primary'
                }`}
              >
                {busy ? '>> выполнение...' : confirmLabel}
              </button>
            </div>
          </div>
        </TuiPanel>
      </div>
    </div>
  );
}
