import { Library, Shield, Users } from 'lucide-react';
import type { ActiveTab } from '../types';

interface MobileBottomNavProps {
  activeTab: ActiveTab;
  isAdmin: boolean;
  incomingFriendCount: number;
  onSelectTab: (tab: ActiveTab) => void;
}

export function MobileBottomNav({
  activeTab,
  isAdmin,
  incomingFriendCount,
  onSelectTab,
}: MobileBottomNavProps) {
  return (
    <nav
      aria-label="Основная навигация"
      className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)]"
    >
      <div className={`grid ${isAdmin ? 'grid-cols-3' : 'grid-cols-2'} divide-x divide-line/50`}>
        <button
          type="button"
          onClick={() => onSelectTab('shelf')}
          aria-label="Полка"
          title="Полка"
          aria-current={activeTab === 'shelf' ? 'page' : undefined}
          className={`relative flex items-center justify-center h-[55px] cursor-pointer transition-colors ${
            activeTab === 'shelf'
              ? 'bg-accent/12 text-accent'
              : 'text-ink-dim active:bg-elevated'
          }`}
        >
          {activeTab === 'shelf' && (
            <span className="absolute top-0 inset-x-0 h-[2px] bg-accent" aria-hidden="true" />
          )}
          <Library className="w-[21px] h-[21px]" strokeWidth={activeTab === 'shelf' ? 2.2 : 1.75} />
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('friends')}
          aria-label={incomingFriendCount > 0 ? `Друзья (${incomingFriendCount})` : 'Друзья'}
          title="Друзья"
          aria-current={activeTab === 'friends' ? 'page' : undefined}
          className={`relative flex items-center justify-center h-[55px] cursor-pointer transition-colors ${
            activeTab === 'friends'
              ? 'bg-accent/12 text-accent'
              : 'text-ink-dim active:bg-elevated'
          }`}
        >
          {activeTab === 'friends' && (
            <span className="absolute top-0 inset-x-0 h-[2px] bg-accent" aria-hidden="true" />
          )}
          <span className="relative inline-flex items-center justify-center">
            <Users className="w-[21px] h-[21px]" strokeWidth={activeTab === 'friends' ? 2.2 : 1.75} />
            {incomingFriendCount > 0 && (
              <span className="absolute -top-[6px] -right-[10px] min-w-[17px] h-[17px] px-[4px] rounded-chip bg-danger text-canvas text-[10.5px] font-bold leading-none flex items-center justify-center">
                {incomingFriendCount > 99 ? '99+' : incomingFriendCount}
              </span>
            )}
          </span>
        </button>

        {isAdmin && (
          <button
            type="button"
            onClick={() => onSelectTab('admin')}
            aria-label="Админ-панель"
            title="Админ-панель"
            aria-current={activeTab === 'admin' ? 'page' : undefined}
            className={`relative flex items-center justify-center h-[55px] cursor-pointer transition-colors ${
              activeTab === 'admin'
                ? 'bg-admin/15 text-admin'
                : 'text-admin/75 active:bg-elevated'
            }`}
          >
            {activeTab === 'admin' && (
              <span className="absolute top-0 inset-x-0 h-[2px] bg-admin" aria-hidden="true" />
            )}
            <Shield className="w-[21px] h-[21px]" strokeWidth={activeTab === 'admin' ? 2.2 : 1.75} />
          </button>
        )}
      </div>
    </nav>
  );
}
