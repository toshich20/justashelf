import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { useBackButtonClose } from '../utils/backNavigation';

interface MobileSlideDrawerProps {
  open: boolean;
  side: 'left' | 'right';
  title: string;
  rightLabel?: ReactNode;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
}

export function MobileSlideDrawer({
  open,
  side,
  title,
  rightLabel,
  onClose,
  footer,
  children,
}: MobileSlideDrawerProps) {
  useBackButtonClose(open, onClose);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  const hiddenTransform = side === 'left' ? '-translate-x-full' : 'translate-x-full';
  const sidePosition =
    side === 'left' ? 'left-0 border-r rounded-r-panel' : 'right-0 border-l rounded-l-panel';

  return (
    <div
      aria-hidden={!open}
      className={`fixed inset-0 z-50 lg:hidden transition-all duration-200 ${
        open ? 'visible pointer-events-auto' : 'invisible pointer-events-none'
      }`}
    >
      {/* Backdrop */}
      <div
        onClick={onClose}
        className={`absolute inset-0 bg-black/70 transition-opacity duration-200 ${
          open ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Sliding Drawer Panel */}
      <div
        role="dialog"
        aria-modal={open}
        aria-label={title}
        className={`absolute inset-y-0 ${sidePosition} w-[min(86vw,21rem)] border-line-strong bg-panel shadow-2xl flex flex-col overflow-hidden transition-transform duration-200 ease-out ${
          open ? 'translate-x-0' : hiddenTransform
        }`}
      >
        <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-line bg-elevated shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-semibold tracking-wider uppercase text-accent truncate">
              ── {title}
            </span>
            {rightLabel && (
              <span className="text-[0.72rem] text-ink-muted shrink-0">{rightLabel}</span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть панель"
            className="p-1 border border-line rounded-chip bg-canvas text-ink-dim active:border-accent active:text-accent cursor-pointer transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {children}
        </div>

        {footer && (
          <div className="border-t border-line bg-canvas p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
