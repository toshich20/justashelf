import { RefreshCw, X } from 'lucide-react';
import type { Category, Item, ItemStatus } from '../types';
import { TuiPanel } from './TuiPanel';
import { UserAvatar } from './UserAvatar';

interface ItemDetailPanelProps {
  item: Item | null;
  categories: Category[];
  readOnly?: boolean;
  active?: boolean;
  onClose?: () => void;
  onStatusChange?: (item: Item, status: ItemStatus) => void;
  onEdit?: (item: Item) => void;
  onReanalyze?: (item: Item) => void;
  onDelete?: (item: Item) => void;
  onClone?: (item: Item) => void;
  onTagClick?: (tag: string) => void;
  cloning?: boolean;
}

const STATUS_STYLE: Record<ItemStatus, { label: string; color: string }> = {
  INBOX: { label: '[inbox]', color: '#e0af68' },
  SAVED: { label: '[saved]', color: '#7dcfff' },
  DONE: { label: '[done]', color: '#9ece6a' },
  ARCHIVED: { label: '[archived]', color: '#565f89' },
};

export function ItemDetailPanel({
  item,
  categories,
  readOnly = false,
  active = false,
  onClose,
  onStatusChange,
  onEdit,
  onReanalyze,
  onDelete,
  onClone,
  onTagClick,
  cloning = false,
}: ItemDetailPanelProps) {
  if (!item) {
    return (
      <TuiPanel title="inspector" className="h-full" bodyClassName="h-full flex items-center justify-center">
        <div className="text-center text-[#565f89] text-xs space-y-1.5 py-12">
          <div>┌────────────────────────┐</div>
          <div>│  выберите объект       │</div>
          <div>│  j/k — навигация       │</div>
          <div>│  n   — добавить новый  │</div>
          <div>└────────────────────────┘</div>
        </div>
      </TuiPanel>
    );
  }

  const category = categories.find((c) => c.id === item.categoryId);
  const schemaList = category?.fieldSchema || [];
  const schemaMap = new Map(schemaList.map((f) => [f.key, f]));
  const schemaOrder = new Map(schemaList.map((f, idx) => [f.key, idx]));
  const metaEntries = Object.entries(item.metadata || {})
    .filter(
      ([, v]) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0)
    )
    .sort(([a], [b]) => {
      const ia = schemaOrder.has(a) ? schemaOrder.get(a)! : 9999;
      const ib = schemaOrder.has(b) ? schemaOrder.get(b)! : 9999;
      return ia - ib;
    });

  return (
    <TuiPanel
      title={`inspector :: #${item.id}`}
      active={active}
      rightLabel={
        <span className="inline-flex items-center gap-2">
          <span style={{ color: item.isPrivate ? '#f7768e' : '#73daca' }}>
            <span className="sm:hidden">{item.isPrivate ? '[LOCK]' : '[PUB]'}</span>
            <span className="hidden sm:inline">
              {item.isPrivate ? '[LOCK:PRIVATE]' : '[PUB:FRIENDS]'}
            </span>
          </span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть инспектор"
              className="inline-flex items-center justify-center p-0.5 border border-[#262b3d] bg-[#161925] text-[#c0caf5] hover:border-[#f7768e] hover:text-[#f7768e] active:border-[#f7768e] active:text-[#f7768e] cursor-pointer transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </span>
      }
      className={onClose ? 'max-h-full flex flex-col' : 'h-full'}
      bodyClassName={
        onClose
          ? 'space-y-4 overflow-y-auto max-h-[calc(100dvh-5rem)]'
          : 'space-y-4 overflow-y-auto max-h-[calc(100vh-165px)]'
      }
    >
      {/* Cover Image */}
      {item.imageUrl && (
        <div className="border border-[#262b3d] bg-[#0c0e14] overflow-hidden">
          <img
            src={item.imageUrl}
            alt={item.title}
            className="w-full max-h-56 object-contain bg-[#090b10]"
          />
        </div>
      )}

      {/* Header */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-[0.72rem]">
          <span
            className="px-1.5 py-0.5 border"
            style={{
              borderColor: `${item.categoryColor}66`,
              color: item.categoryColor,
              backgroundColor: `${item.categoryColor}14`,
            }}
          >
            {item.categoryIcon} {item.categoryName}
          </span>
          <span style={{ color: STATUS_STYLE[item.status].color }}>
            {STATUS_STYLE[item.status].label}
          </span>
          {readOnly && (
            <span className="inline-flex items-center gap-1.5 text-[#7982a9]">
              <UserAvatar username={item.ownerUsername} avatarUrl={item.ownerAvatarUrl} size="xs" />
              <span>by @{item.ownerUsername}</span>
            </span>
          )}
        </div>

        <h2 className="text-base font-bold text-[#c0caf5] break-words leading-snug">
          {item.title}
        </h2>

        {item.summary && (
          <p className="text-xs text-[#a9b1d6] leading-relaxed whitespace-pre-wrap">
            {item.summary}
          </p>
        )}
      </div>

      {/* Source Link */}
      {item.sourceUrl && (
        <div className="border border-[#262b3d] bg-[#0c0e14] px-2.5 py-1.5 text-xs flex items-center justify-between gap-2">
          <span className="text-[#565f89] shrink-0">src:</span>
          <a
            href={item.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#7dcfff] hover:underline truncate flex-1"
          >
            {item.sourceUrl}
          </a>
        </div>
      )}

      {/* Dynamic Metadata Table */}
      {metaEntries.length > 0 && (
        <div className="border border-[#262b3d] bg-[#0c0e14]">
          <div className="px-2.5 py-1 border-b border-[#262b3d] text-[0.68rem] uppercase tracking-wider text-[#565f89]">
            metadata
          </div>
          <div className="divide-y divide-[#262b3d]/60">
            {metaEntries.map(([key, value]) => {
              const def = schemaMap.get(key);
              const label = def?.label || key;
              const isUrl =
                def?.type === 'url' ||
                (typeof value === 'string' && /^https?:\/\//i.test(value));
              return (
                <div key={key} className="px-2.5 py-2 text-xs flex flex-col gap-0.5">
                  <span className="text-[0.68rem] uppercase text-[#7982a9]">{label}</span>
                  {Array.isArray(value) ? (
                    <ul className="space-y-1.5 text-[#c0caf5] pt-0.5">
                      {value.map((v, i) => {
                        const str = String(v).trim();
                        const numMatch = str.match(/^(\d+[.)])\s+(.*)$/);
                        return (
                          <li key={i} className="flex gap-2 leading-relaxed">
                            {numMatch ? (
                              <>
                                <span className="text-[#7dcfff] font-semibold shrink-0">{numMatch[1]}</span>
                                <span>{numMatch[2]}</span>
                              </>
                            ) : (
                              <>
                                <span className="text-[#565f89] shrink-0">·</span>
                                <span>{str}</span>
                              </>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  ) : isUrl ? (
                    <a
                      href={String(value)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#7dcfff] hover:underline break-all"
                    >
                      {String(value)}
                    </a>
                  ) : typeof value === 'boolean' ? (
                    <span className={value ? 'text-[#9ece6a]' : 'text-[#565f89]'}>
                      {value ? 'да' : 'нет'}
                    </span>
                  ) : (
                    <span className="text-[#c0caf5] break-words">{String(value)}</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tags */}
      {item.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {item.tags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => onTagClick?.(tag)}
              className="px-1.5 py-0.5 border border-[#262b3d] bg-[#161925] text-[0.72rem] text-[#7dcfff] hover:border-[#7dcfff] cursor-pointer"
            >
              #{tag}
            </button>
          ))}
        </div>
      )}

      {/* Status Switcher + Actions */}
      <div className="pt-3 border-t border-[#262b3d] space-y-2.5">
        {!readOnly && onStatusChange && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
            {(['INBOX', 'SAVED', 'DONE', 'ARCHIVED'] as ItemStatus[]).map((st) => {
              const info = STATUS_STYLE[st];
              const active = item.status === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => onStatusChange(item, st)}
                  style={{
                    borderColor: active ? info.color : '#262b3d',
                    color: active ? info.color : '#565f89',
                    backgroundColor: active ? `${info.color}18` : '#0c0e14',
                  }}
                  className="border py-1 text-[0.72rem] cursor-pointer"
                >
                  {info.label}
                </button>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          {readOnly ? (
            <button
              type="button"
              disabled={cloning}
              onClick={() => onClone?.(item)}
              className="tui-btn tui-btn-primary w-full"
            >
              {cloning ? '>> копирование...' : '[+ сохранить к себе на полку]'}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onEdit?.(item)}
                className="tui-btn tui-btn-primary flex-1"
              >
                [edit (e)]
              </button>
              {onReanalyze && (
                <button
                  type="button"
                  onClick={() => onReanalyze(item)}
                  title="Прогнать объект через AI-пайплайн ещё раз"
                  aria-label="Прогнать объект через AI-пайплайн ещё раз"
                  className="tui-btn w-9 h-8 p-0 text-[#7dcfff]"
                >
                  <RefreshCw strokeWidth={2.2} className="w-4 h-4 shrink-0" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onDelete?.(item)}
                className="tui-btn tui-btn-danger"
              >
                [del]
              </button>
            </>
          )}
        </div>

        <div className="text-[0.68rem] text-[#565f89] flex justify-between">
          <span>added: {new Date(item.createdAt).toLocaleDateString('ru-RU')}</span>
          <span>updated: {new Date(item.updatedAt).toLocaleDateString('ru-RU')}</span>
        </div>
      </div>
    </TuiPanel>
  );
}
