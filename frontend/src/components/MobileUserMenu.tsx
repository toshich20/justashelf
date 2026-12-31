import { ChevronDown, LayoutGrid, LogOut, Palette } from 'lucide-react';
import type { ActiveTab, AiStatus, TelegramStatus, UiTheme, UserProfile } from '../types';
import { normalizeTheme } from '../utils/theme';
import { AccentColorPicker } from './AccentColorPicker';
import { UserAvatar } from './UserAvatar';

interface MobileUserMenuProps {
  user: UserProfile;
  open: boolean;
  activeTab: ActiveTab;
  categoriesCount: number;
  aiStatus: AiStatus | null;
  telegramStatus: TelegramStatus | null;
  savingTheme?: boolean;
  savingAccent?: boolean;
  onToggle: () => void;
  onClose: () => void;
  onOpenAvatar: () => void;
  onChangeTheme: (theme: UiTheme) => void;
  onChangeAccentColor: (accentColor: string | null) => void;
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
  savingTheme = false,
  savingAccent = false,
  onToggle,
  onClose,
  onOpenAvatar,
  onChangeTheme,
  onChangeAccentColor,
  onOpenCategories,
  onOpenYtAuth,
  onOpenTelegram,
  onOpenHelp,
  onLogout,
}: MobileUserMenuProps) {
  const currentTheme = normalizeTheme(user.theme);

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
        className={`relative z-50 flex items-center gap-1.5 px-1.5 py-1 border rounded-ctrl cursor-pointer transition-colors ${
          open
            ? 'border-accent bg-accent/12 text-accent'
            : activeTab === 'categories'
              ? 'border-accent bg-accent/12 text-accent md:border-line md:bg-elevated md:text-ink md:hover:border-accent'
              : 'border-line bg-elevated text-ink hover:border-accent active:border-accent'
        }`}
      >
        <UserAvatar
          username={user.username}
          displayName={user.displayName}
          avatarUrl={user.avatarUrl}
          size="sm"
          className={open ? 'border-accent' : ''}
        />
        <span className="hidden min-[480px]:inline text-xs text-teal max-w-[5.5rem] md:max-w-[10rem] truncate">
          @{user.username}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 transition-transform ${
            open ? 'rotate-180 text-accent' : 'text-ink-dim'
          }`}
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-2 z-50 w-72 max-w-[calc(100vw-1rem)] max-h-[calc(100dvh-5rem)] overflow-y-auto border border-[var(--border-panel-active)] rounded-panel bg-panel shadow-2xl"
        >
          {/* Profile header (opens profile modal with avatar & theme) */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenAvatar();
            }}
            className="w-full p-3 border-b border-line bg-elevated hover:bg-hover active:bg-hover flex items-center gap-3 text-left cursor-pointer transition-colors"
          >
            <UserAvatar
              username={user.username}
              displayName={user.displayName}
              avatarUrl={user.avatarUrl}
              size="md"
              className="border-accent/50"
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-ink truncate">
                {user.displayName || user.username}
              </div>
              <div className="text-[0.72rem] text-teal truncate">@{user.username}</div>
              <div className="text-[0.65rem] text-ink-muted mt-0.5">профиль, аватар и тема</div>
            </div>
          </button>

          {/* Navigation, Theme, Status & Integration items */}
          <div className="p-2.5 space-y-2">
            {/* Theme quick switcher */}
            <div className="px-2.5 py-2 border border-line rounded-ctrl bg-canvas space-y-1.5">
              <div className="flex items-center justify-between text-[0.7rem] text-ink-dim">
                <span className="inline-flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5 text-accent shrink-0" />
                  <span>Тема интерфейса</span>
                </span>
                <span className="text-[0.64rem] text-ink-muted">
                  {currentTheme === 'modern' ? 'тёмно-серая' : 'TUI'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  disabled={savingTheme}
                  onClick={() => onChangeTheme('tui')}
                  aria-pressed={currentTheme === 'tui'}
                  className={`py-1 px-2 text-[0.7rem] border rounded-chip cursor-pointer transition-colors ${
                    currentTheme === 'tui'
                      ? 'border-accent bg-accent/15 text-accent font-semibold'
                      : 'border-line bg-elevated text-ink-dim hover:text-ink hover:border-line-strong'
                  }`}
                >
                  TUI
                </button>
                <button
                  type="button"
                  disabled={savingTheme}
                  onClick={() => onChangeTheme('modern')}
                  aria-pressed={currentTheme === 'modern'}
                  className={`py-1 px-2 text-[0.7rem] border rounded-chip cursor-pointer transition-colors ${
                    currentTheme === 'modern'
                      ? 'border-accent bg-accent/15 text-accent font-semibold'
                      : 'border-line bg-elevated text-ink-dim hover:text-ink hover:border-line-strong'
                  }`}
                >
                  Тёмно-серая
                </button>
              </div>

              <AccentColorPicker
                theme={currentTheme}
                accentColor={user.accentColor}
                saving={savingAccent}
                embedded
                onChange={onChangeAccentColor}
              />
            </div>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCategories();
              }}
              aria-current={activeTab === 'categories' ? 'page' : undefined}
              className={`w-full text-left text-xs px-2.5 py-2 border rounded-ctrl cursor-pointer transition-colors flex items-center justify-between gap-2 ${
                activeTab === 'categories'
                  ? 'border-accent bg-accent/12 text-accent'
                  : 'border-line bg-elevated text-ink hover:border-accent hover:text-accent active:border-accent active:text-accent'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <LayoutGrid className="w-3.5 h-3.5 text-accent shrink-0" />
                <span>Категории</span>
              </span>
              <span className="text-[0.68rem] text-ink-muted">[{categoriesCount}]</span>
            </button>

            {aiStatus && (
              <div
                title={`${aiStatus.baseUrl} — ${aiStatus.message}`}
                className="px-2.5 py-2 border border-line rounded-ctrl bg-canvas space-y-0.5"
              >
                <div className="flex items-center gap-1.5 text-xs">
                  <span className={aiStatus.available ? 'text-ok' : 'text-warn'}>
                    {aiStatus.available ? '●' : '○'}
                  </span>
                  <span className="text-ink-dim shrink-0">AI:</span>
                  <span className="text-ink truncate">{aiStatus.model}</span>
                </div>
                {aiStatus.message && (
                  <div className="text-[0.66rem] text-ink-muted truncate">{aiStatus.message}</div>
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
                className={`w-full text-left text-xs px-2.5 py-2 border rounded-ctrl cursor-pointer transition-colors flex items-center justify-between gap-2 ${
                  aiStatus.youtubeCookiesConfigured
                    ? 'border-ok/50 bg-ok/10 text-ok hover:bg-ok/15'
                    : 'border-warn/50 bg-warn/10 text-warn hover:border-accent'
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
                className={`w-full text-left text-xs px-2.5 py-2 border rounded-ctrl cursor-pointer transition-colors ${
                  telegramStatus.linked
                    ? 'border-ok/50 bg-ok/10 text-ok hover:bg-ok/15'
                    : 'border-accent/50 bg-accent/10 text-accent hover:border-accent'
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
              className="w-full text-left text-xs px-2.5 py-2 border border-line rounded-ctrl bg-elevated text-ink hover:border-accent hover:text-accent active:border-accent active:text-accent cursor-pointer transition-colors flex items-center justify-between gap-2"
            >
              <span className="text-accent font-semibold">[?]</span>
              <span className="flex-1 text-ink-dim">Справка и клавиши</span>
            </button>
          </div>

          {/* Logout */}
          <div className="p-2 border-t border-line bg-canvas">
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
