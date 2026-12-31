import type { Category, ItemStatus } from '../types';

export const STATUS_BADGE: Record<ItemStatus, { label: string; color: string; next: ItemStatus }> = {
  SAVED: { label: '[saved]', color: 'var(--accent-primary)', next: 'ARCHIVED' },
  ARCHIVED: { label: '[archived]', color: 'var(--text-muted)', next: 'SAVED' },
};

interface ShelvesListProps {
  categories: Category[];
  selectedCategoryId: number | null;
  allItemsCount: number;
  onSelectCategory: (categoryId: number | null) => void;
}

export function ShelvesList({
  categories,
  selectedCategoryId,
  allItemsCount,
  onSelectCategory,
}: ShelvesListProps) {
  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={() => onSelectCategory(null)}
        className={`w-full text-left px-2 py-1.5 text-xs border rounded-ctrl flex items-center justify-between cursor-pointer transition-colors ${
          selectedCategoryId === null
            ? 'border-accent bg-accent/12 text-accent'
            : 'border-transparent hover:bg-elevated text-ink'
        }`}
      >
        <span>* все полки</span>
        <span className="text-ink-muted">
          {selectedCategoryId === null ? allItemsCount : ''}
        </span>
      </button>
      {categories.map((cat) => {
        const active = selectedCategoryId === cat.id;
        return (
          <button
            key={cat.id}
            type="button"
            onClick={() => onSelectCategory(cat.id)}
            className={`w-full text-left px-2 py-1.5 text-xs border rounded-ctrl flex items-center justify-between gap-2 cursor-pointer transition-colors ${
              active
                ? 'border-accent bg-elevated text-ink'
                : 'border-transparent hover:bg-elevated text-ink-soft'
            }`}
          >
            <span className="truncate flex items-center gap-2">
              <span style={{ color: cat.accentColor }}>{cat.icon}</span>
              <span className="truncate">{cat.name}</span>
            </span>
            <span className="text-[0.72rem] text-ink-muted shrink-0">{cat.itemCount}</span>
          </button>
        );
      })}
    </div>
  );
}

interface FiltersPanelProps {
  selectedStatus: ItemStatus | null;
  privacyFilter: 'all' | 'public' | 'private';
  selectedTag: string | null;
  allTags: string[];
  onSelectStatus: (status: ItemStatus | null) => void;
  onSelectPrivacy: (privacy: 'all' | 'public' | 'private') => void;
  onSelectTag: (tag: string | null) => void;
}

export function FiltersPanel({
  selectedStatus,
  privacyFilter,
  selectedTag,
  allTags,
  onSelectStatus,
  onSelectPrivacy,
  onSelectTag,
}: FiltersPanelProps) {
  return (
    <div className="space-y-3">
      <div>
        <div className="text-[0.68rem] uppercase text-ink-muted mb-1.5">статус</div>
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => onSelectStatus(null)}
            className={`px-2 py-0.5 text-[0.72rem] border rounded-chip cursor-pointer transition-colors ${
              selectedStatus === null
                ? 'border-accent text-accent bg-accent/10'
                : 'border-line text-ink-muted hover:border-line-strong'
            }`}
          >
            [all]
          </button>
          {(['SAVED', 'ARCHIVED'] as ItemStatus[]).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => onSelectStatus(selectedStatus === st ? null : st)}
              style={{
                borderColor: selectedStatus === st ? STATUS_BADGE[st].color : 'var(--border-dim)',
                color: selectedStatus === st ? STATUS_BADGE[st].color : 'var(--text-muted)',
              }}
              className="px-2 py-0.5 text-[0.72rem] border rounded-chip cursor-pointer transition-colors"
            >
              {STATUS_BADGE[st].label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="text-[0.68rem] uppercase text-ink-muted mb-1.5">приватность</div>
        <div className="grid grid-cols-3 gap-1">
          {(
            [
              ['all', 'все'],
              ['public', 'public'],
              ['private', 'private'],
            ] as const
          ).map(([val, lbl]) => (
            <button
              key={val}
              type="button"
              onClick={() => onSelectPrivacy(val)}
              className={`py-1 text-[0.72rem] border rounded-ctrl cursor-pointer transition-colors ${
                privacyFilter === val
                  ? 'border-accent text-accent bg-accent/10'
                  : 'border-line text-ink-muted hover:border-line-strong'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {allTags.length > 0 && (
        <div>
          <div className="text-[0.68rem] uppercase text-ink-muted mb-1.5 flex justify-between">
            <span>теги</span>
            {selectedTag && (
              <button
                type="button"
                onClick={() => onSelectTag(null)}
                className="text-danger cursor-pointer"
              >
                [сброс]
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1">
            {allTags.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => onSelectTag(selectedTag === t ? null : t)}
                className={`px-1.5 py-0.5 text-[0.72rem] border rounded-chip cursor-pointer transition-colors ${
                  selectedTag === t
                    ? 'border-accent bg-accent/15 text-accent'
                    : 'border-line bg-canvas text-ink-dim hover:text-ink hover:border-line-strong'
                }`}
              >
                #{t}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
