import { ChevronDown, LayoutGrid, LogOut } from 'lucide-react';
import type { ActiveTab, AiStatus, TelegramStatus, UserProfile } from '../types';
import { UserAvatar } from './UserAvatar';

interface MobileUserMenuProps {
  user: UserProfile;
  open: boolean;
  activeTab: ActiveTab;
  categoriesCount: number;
  aiStatus: AiStatus | null;
  telegramStatus: TelegramStatus | null;
  onToggle: () => void;
  onClose: () => void;
  onOpenAvatar: () => void;
  onOpenCategories: () => void;
  onOpenYtAuth: () => void;
  onOpenTelegram: () => void;
  onOpenHelp: () => void;
  onLogout: () => void;
}

export function MobileUserMenu({
  user,
  open,
  activeTab,
  categoriesCount,
  aiStatus,
  telegramStatus,
  onToggle,
  onClose,
  onOpenAvatar,
  onOpenCategories,
  onOpenYtAuth,
  onOpenTelegram,
  onOpenHelp,
  onLogout,
}: MobileUserMenuProps) {
  return (
    <div className="relative shrink-0">
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/55 md:bg-transparent"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Меню пользователя"
        className={`relative z-50 flex items-center gap-1.5 px-1.5 py-1 border cursor-pointer transition-colors ${
          open
            ? 'border-[#7dcfff] bg-[#7dcfff]/12 text-[#7dcfff]'
            : activeTab === 'categories'
              ? 'border-[#7dcfff] bg-[#7dcfff]/12 text-[#7dcfff] md:border-[#262b3d] md:bg-[#161925] md:text-[#c0caf5] md:hover:border-[#7dcfff]'
              : 'border-[#262b3d] bg-[#161925] text-[#c0caf5] hover:border-[#7dcfff] active:border-[#7dcfff]'
        }`}
      >
        <UserAvatar
          username={user.username}
          displayName={user.displayName}
          avatarUrl={user.avatarUrl}
          size="sm"
          className={open ? 'border-[#7dcfff]' : ''}
        />
        <span className="hidden min-[480px]:inline text-xs text-[#73daca] max-w-[5.5rem] md:max-w-[10rem] truncate">
          @{user.username}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 transition-transform ${
            open ? 'rotate-180 text-[#7dcfff]' : 'text-[#7982a9]'
          }`}
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-2 z-50 w-72 max-w-[calc(100vw-1rem)] max-h-[calc(100dvh-5rem)] overflow-y-auto border border-[#7dcfff] bg-[#11131b] shadow-2xl"
        >
          {/* Profile header (opens avatar editor) */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenAvatar();
            }}
            className="w-full p-3 border-b border-[#262b3d] bg-[#161925] hover:bg-[#1b2030] active:bg-[#1b2030] flex items-center gap-3 text-left cursor-pointer transition-colors"
          >
            <UserAvatar
              username={user.username}
              displayName={user.displayName}
              avatarUrl={user.avatarUrl}
              size="md"
              className="border-[#7dcfff]/50"
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#c0caf5] truncate">
                {user.displayName || user.username}
              </div>
              <div className="text-[0.72rem] text-[#73daca] truncate">@{user.username}</div>
              <div className="text-[0.65rem] text-[#565f89] mt-0.5">сменить аватарку</div>
            </div>
          </button>

          {/* Navigation, Status & Integration items */}
          <div className="p-2.5 space-y-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCategories();
              }}
              aria-current={activeTab === 'categories' ? 'page' : undefined}
              className={`w-full text-left text-xs px-2.5 py-2 border cursor-pointer transition-colors flex items-center justify-between gap-2 ${
                activeTab === 'categories'
                  ? 'border-[#7dcfff] bg-[#7dcfff]/12 text-[#7dcfff]'
                  : 'border-[#262b3d] bg-[#161925] text-[#c0caf5] hover:border-[#7dcfff] hover:text-[#7dcfff] active:border-[#7dcfff] active:text-[#7dcfff]'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <LayoutGrid className="w-3.5 h-3.5 text-[#7dcfff] shrink-0" />
                <span>Категории</span>
              </span>
              <span className="text-[0.68rem] text-[#565f89]">[{categoriesCount}]</span>
            </button>

            {aiStatus && (
              <div
                title={`${aiStatus.baseUrl} — ${aiStatus.message}`}
                className="px-2.5 py-2 border border-[#262b3d] bg-[#0c0e14] space-y-0.5"
              >
                <div className="flex items-center gap-1.5 text-xs">
                  <span className={aiStatus.available ? 'text-[#9ece6a]' : 'text-[#e0af68]'}>
                    {aiStatus.available ? '●' : '○'}
                  </span>
                  <span className="text-[#7982a9] shrink-0">AI:</span>
                  <span className="text-[#c0caf5] truncate">{aiStatus.model}</span>
                </div>
                {aiStatus.message && (
                  <div className="text-[0.66rem] text-[#565f89] truncate">{aiStatus.message}</div>
                )}
              </div>
            )}

            {aiStatus?.canManageCookies && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenYtAuth();
                }}
                title="Настройка YouTube cookies.txt для субтитров и Whisper-транскрибации"
                className={`w-full text-left text-xs px-2.5 py-2 border cursor-pointer transition-colors flex items-center justify-between gap-2 ${
                  aiStatus.youtubeCookiesConfigured
                    ? 'border-[#9ece6a]/50 bg-[#9ece6a]/10 text-[#9ece6a] hover:bg-[#9ece6a]/15'
                    : 'border-[#e0af68]/50 bg-[#e0af68]/10 text-[#e0af68] hover:border-[#7dcfff]'
                }`}
              >
                <span>{aiStatus.youtubeCookiesConfigured ? '[YT: ✓]' : '[YT: auth]'}</span>
                <span className="text-[0.68rem] opacity-80">YouTube cookies</span>
              </button>
            )}

            {telegramStatus && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenTelegram();
                }}
                title={
                  telegramStatus.linked
                    ? 'Telegram привязан — нажмите для управления или перепривязки'
                    : 'Получить одноразовый код для привязки Telegram-бота'
                }
                className={`w-full text-left text-xs px-2.5 py-2 border cursor-pointer transition-colors ${
                  telegramStatus.linked
                    ? 'border-[#9ece6a]/50 bg-[#9ece6a]/10 text-[#9ece6a] hover:bg-[#9ece6a]/15'
                    : 'border-[#7dcfff]/50 bg-[#7dcfff]/10 text-[#7dcfff] hover:border-[#7dcfff]'
                }`}
              >
                {telegramStatus.linked ? '[Telegram: авторизован]' : '[получить код для Telegram]'}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenHelp();
              }}
              className="w-full text-left text-xs px-2.5 py-2 border border-[#262b3d] bg-[#161925] text-[#c0caf5] hover:border-[#7dcfff] hover:text-[#7dcfff] active:border-[#7dcfff] active:text-[#7dcfff] cursor-pointer transition-colors flex items-center justify-between gap-2"
            >
              <span className="text-[#7dcfff] font-semibold">[?]</span>
              <span className="flex-1 text-[#7982a9]">Справка и клавиши</span>
            </button>
          </div>

          {/* Logout */}
          <div className="p-2 border-t border-[#262b3d] bg-[#0c0e14]">
            <button
              type="button"
              onClick={() => {
                onClose();
                onLogout();
              }}
              className="w-full tui-btn tui-btn-danger py-1.5 text-xs justify-center"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>[exit] выйти</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
