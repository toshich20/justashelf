import type { Category, ItemStatus } from '../types';

export const STATUS_BADGE: Record<ItemStatus, { label: string; color: string; next: ItemStatus }> = {
  INBOX: { label: '[inbox]', color: '#e0af68', next: 'SAVED' },
  SAVED: { label: '[saved]', color: '#7dcfff', next: 'DONE' },
  DONE: { label: '[done]', color: '#9ece6a', next: 'SAVED' },
  ARCHIVED: { label: '[archived]', color: '#565f89', next: 'SAVED' },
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
        className={`w-full text-left px-2 py-1.5 text-xs border flex items-center justify-between cursor-pointer transition-colors ${
          selectedCategoryId === null
            ? 'border-[#7dcfff] bg-[#7dcfff]/12 text-[#7dcfff]'
            : 'border-transparent hover:bg-[#161925] text-[#c0caf5]'
        }`}
      >
        <span>* все полки</span>
        <span className="text-[#565f89]">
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
            className={`w-full text-left px-2 py-1.5 text-xs border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
              active
                ? 'border-[#7dcfff] bg-[#161925] text-[#c0caf5]'
                : 'border-transparent hover:bg-[#161925] text-[#a9b1d6]'
            }`}
          >
            <span className="truncate flex items-center gap-2">
              <span style={{ color: cat.accentColor }}>{cat.icon}</span>
              <span className="truncate">{cat.name}</span>
            </span>
            <span className="text-[0.72rem] text-[#565f89] shrink-0">{cat.itemCount}</span>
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
        <div className="text-[0.68rem] uppercase text-[#565f89] mb-1.5">статус</div>
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => onSelectStatus(null)}
            className={`px-2 py-0.5 text-[0.72rem] border cursor-pointer ${
              selectedStatus === null
                ? 'border-[#7dcfff] text-[#7dcfff] bg-[#7dcfff]/10'
                : 'border-[#262b3d] text-[#565f89]'
            }`}
          >
            [all]
          </button>
          {(['INBOX', 'SAVED', 'DONE', 'ARCHIVED'] as ItemStatus[]).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => onSelectStatus(selectedStatus === st ? null : st)}
              style={{
                borderColor: selectedStatus === st ? STATUS_BADGE[st].color : '#262b3d',
                color: selectedStatus === st ? STATUS_BADGE[st].color : '#565f89',
              }}
              className="px-2 py-0.5 text-[0.72rem] border cursor-pointer"
            >
              {STATUS_BADGE[st].label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="text-[0.68rem] uppercase text-[#565f89] mb-1.5">приватность</div>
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
              className={`py-1 text-[0.72rem] border cursor-pointer ${
                privacyFilter === val
                  ? 'border-[#7dcfff] text-[#7dcfff] bg-[#7dcfff]/10'
                  : 'border-[#262b3d] text-[#565f89]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {allTags.length > 0 && (
        <div>
          <div className="text-[0.68rem] uppercase text-[#565f89] mb-1.5 flex justify-between">
            <span>теги</span>
            {selectedTag && (
              <button
                type="button"
                onClick={() => onSelectTag(null)}
                className="text-[#f7768e] cursor-pointer"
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
                className={`px-1.5 py-0.5 text-[0.72rem] border cursor-pointer ${
                  selectedTag === t
                    ? 'border-[#7dcfff] bg-[#7dcfff]/15 text-[#7dcfff]'
                    : 'border-[#262b3d] bg-[#0c0e14] text-[#7982a9] hover:text-[#c0caf5]'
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
