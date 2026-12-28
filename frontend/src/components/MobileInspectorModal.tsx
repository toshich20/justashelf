import { useEffect, useRef } from 'react';
import type { Category, Item, ItemStatus } from '../types';
import { useBackButtonClose } from '../utils/backNavigation';
import { ItemDetailPanel } from './ItemDetailPanel';

interface MobileInspectorModalProps {
  open: boolean;
  item: Item | null;
  categories: Category[];
  readOnly?: boolean;
  cloning?: boolean;
  notice?: string;
  disableEscape?: boolean;
  onClose: () => void;
  onStatusChange?: (item: Item, status: ItemStatus) => void;
  onEdit?: (item: Item) => void;
  onReanalyze?: (item: Item) => void;
  onDelete?: (item: Item) => void;
  onClone?: (item: Item) => void;
  onTagClick?: (tag: string) => void;
}

export function MobileInspectorModal({
  open,
  item,
  categories,
  readOnly = false,
  cloning = false,
  notice,
  disableEscape = false,
  onClose,
  onStatusChange,
  onEdit,
  onReanalyze,
  onDelete,
  onClone,
  onTagClick,
}: MobileInspectorModalProps) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useBackButtonClose(open && Boolean(item), () => onCloseRef.current());

  // Lock body scroll only while modal is open on mobile/tablet (< lg) and auto-close on resize to desktop
  useEffect(() => {
    if (!open || !item) return;

    const mq = window.matchMedia('(min-width: 1024px)');
    if (mq.matches) {
      onCloseRef.current();
      return;
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function handleMediaChange(e: MediaQueryListEvent) {
      if (e.matches) onCloseRef.current();
    }

    mq.addEventListener('change', handleMediaChange);
    return () => {
      document.body.style.overflow = prevOverflow;
      mq.removeEventListener('change', handleMediaChange);
    };
  }, [open, Boolean(item)]);

  useEffect(() => {
    if (!open || !item || disableEscape) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, Boolean(item), disableEscape]);

  if (!open || !item) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Инспектор: ${item.title}`}
      onClick={onClose}
      className="fixed inset-0 z-[45] lg:hidden bg-black/80 flex items-center justify-center p-3 pt-5 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-full flex flex-col gap-2"
      >
        {notice && (
          <div className="border border-[#9ece6a]/60 bg-[#11131b] text-[#9ece6a] px-3 py-2 text-xs shrink-0">
            ✓ {notice}
          </div>
        )}
        <ItemDetailPanel
          item={item}
          categories={categories}
          readOnly={readOnly}
          cloning={cloning}
          active
          onClose={onClose}
          onStatusChange={onStatusChange}
          onEdit={onEdit}
          onReanalyze={onReanalyze}
          onDelete={onDelete}
          onClone={onClone}
          onTagClick={onTagClick}
        />
      </div>
    </div>
  );
}
