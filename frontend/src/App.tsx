import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Layers, LayoutGrid, Library, Shield, SlidersHorizontal, Users } from 'lucide-react';
import { api, getToken, setToken } from './api';
import { AddEditModal } from './components/AddEditModal';
import { AdminView } from './components/AdminView';
import { AuthScreen } from './components/AuthScreen';
import { AvatarModal } from './components/AvatarModal';
import { CategoriesView } from './components/CategoriesView';
import { FriendsView } from './components/FriendsView';
import { HelpModal } from './components/HelpModal';
import { ItemDetailPanel } from './components/ItemDetailPanel';
import { MobileBottomNav } from './components/MobileBottomNav';
import { MobileInspectorModal } from './components/MobileInspectorModal';
import { MobileSlideDrawer } from './components/MobileSlideDrawer';
import { MobileUserMenu } from './components/MobileUserMenu';
import { FiltersPanel, ShelvesList, STATUS_BADGE } from './components/ShelfSidebarPanels';
import { TelegramLinkModal } from './components/TelegramLinkModal';
import { TuiPanel } from './components/TuiPanel';
import { UserAvatar } from './components/UserAvatar';
import { YouTubeAuthModal } from './components/YouTubeAuthModal';
import type { ActiveTab, AiStatus, Category, Item, ItemStatus, TelegramStatus, UserProfile } from './types';
import { useBackButtonClose } from './utils/backNavigation';

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('shelf');
  const [categories, setCategories] = useState<Category[]>([]);
  const [editingCategoryId, setEditingCategoryId] = useState<number | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [telegramStatus, setTelegramStatus] = useState<TelegramStatus | null>(null);
  const [incomingFriendCount, setIncomingFriendCount] = useState(0);

  // Filters
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [selectedStatus, setSelectedStatus] = useState<ItemStatus | null>(null);
  const [privacyFilter, setPrivacyFilter] = useState<'all' | 'public' | 'private'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);

  // Selection & modals
  const [selectedItemId, setSelectedItemId] = useState<number | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [reanalyzeOnOpen, setReanalyzeOnOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [ytAuthOpen, setYtAuthOpen] = useState(false);
  const [tgModalOpen, setTgModalOpen] = useState(false);
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);
  const [mobileUserMenuOpen, setMobileUserMenuOpen] = useState(false);
  const [mobileShelfDrawer, setMobileShelfDrawer] = useState<'shelves' | 'filters' | null>(null);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [loadingItems, setLoadingItems] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);

  // Check existing JWT on load
  useEffect(() => {
    async function initAuth() {
      if (!getToken()) {
        setAuthChecked(true);
        return;
      }
      try {
        const profile = await api.me();
        setUser(profile);
      } catch {
        setToken(null);
      } finally {
        setAuthChecked(true);
      }
    }
    void initAuth();
  }, []);

  const loadCategories = useCallback(async () => {
    const cats = await api.listCategories();
    setCategories(cats);
  }, []);

  const loadItems = useCallback(async () => {
    setLoadingItems(true);
    try {
      const list = await api.listItems({
        categoryId: selectedCategoryId,
        status: selectedStatus,
        isPrivate: privacyFilter === 'all' ? null : privacyFilter === 'private',
        q: searchQuery,
        tag: selectedTag || undefined,
      });
      setItems(list);
      setSelectedItemId((prev) => {
        if (prev && list.some((i) => i.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    } finally {
      setLoadingItems(false);
    }
  }, [selectedCategoryId, selectedStatus, privacyFilter, searchQuery, selectedTag]);

  const loadMetaStatus = useCallback(async () => {
    try {
      const [ai, fr, tg] = await Promise.all([api.aiStatus(), api.getFriends(), api.telegramStatus()]);
      setAiStatus(ai);
      setIncomingFriendCount(fr.incomingRequests.length);
      setTelegramStatus(tg);
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    void loadCategories();
    void loadMetaStatus();
  }, [user, loadCategories, loadMetaStatus]);

  useEffect(() => {
    if (!user) return;
    const t = setTimeout(() => {
      void loadItems();
    }, 120);
    return () => clearTimeout(t);
  }, [user, loadItems]);

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedItemId) || null,
    [items, selectedItemId]
  );

  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === selectedCategoryId) || null,
    [categories, selectedCategoryId]
  );

  const activeFilterCount =
    (selectedStatus ? 1 : 0) + (privacyFilter !== 'all' ? 1 : 0) + (selectedTag ? 1 : 0);

  // Collect popular tags across visible items
  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      for (const t of item.tags) {
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 14)
      .map(([tag]) => tag);
  }, [items]);

  // Global TUI keyboard shortcuts
  useEffect(() => {
    if (!user) return;
    function onKeyDown(e: KeyboardEvent) {
      if (modalOpen) return;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (tgModalOpen) setTgModalOpen(false);
        else if (ytAuthOpen) setYtAuthOpen(false);
        else if (helpOpen) setHelpOpen(false);
        else if (mobileShelfDrawer !== null) setMobileShelfDrawer(null);
        else if (mobileUserMenuOpen) setMobileUserMenuOpen(false);
        else if (isTyping) target?.blur();
        return;
      }

      if (isTyping || e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === '?') {
        e.preventDefault();
        setHelpOpen((v) => !v);
      } else if (e.key === 'n') {
        e.preventDefault();
        setEditingItem(null);
        setReanalyzeOnOpen(false);
        setModalOpen(true);
      } else if (e.key === '1') {
        setActiveTab('shelf');
      } else if (e.key === '2') {
        setActiveTab('friends');
      } else if (e.key === '3') {
        setActiveTab('categories');
      } else if (e.key === '4' && user?.isAdmin) {
        setActiveTab('admin');
      } else if (e.key === '/' && activeTab === 'shelf') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if ((e.key === 'j' || e.key === 'ArrowDown') && activeTab === 'shelf' && items.length > 0) {
        e.preventDefault();
        const idx = items.findIndex((i) => i.id === selectedItemId);
        const next = items[Math.min(items.length - 1, idx + 1)] || items[0];
        setSelectedItemId(next.id);
      } else if ((e.key === 'k' || e.key === 'ArrowUp') && activeTab === 'shelf' && items.length > 0) {
        e.preventDefault();
        const idx = items.findIndex((i) => i.id === selectedItemId);
        const prev = items[Math.max(0, idx - 1)] || items[0];
        setSelectedItemId(prev.id);
      } else if ((e.key === 'ArrowRight' || e.key === 'l') && activeTab === 'shelf' && categories.length > 0) {
        e.preventDefault();
        const order: (number | null)[] = [null, ...categories.map((c) => c.id)];
        const cur = order.indexOf(selectedCategoryId);
        const next = order[(cur + 1) % order.length];
        setSelectedCategoryId(next);
      } else if ((e.key === 'ArrowLeft' || e.key === 'h') && activeTab === 'shelf' && categories.length > 0) {
        e.preventDefault();
        const order: (number | null)[] = [null, ...categories.map((c) => c.id)];
        const cur = order.indexOf(selectedCategoryId);
        const prev = order[(cur - 1 + order.length) % order.length];
        setSelectedCategoryId(prev);
      } else if (e.key === ' ' && activeTab === 'shelf' && selectedItem) {
        e.preventDefault();
        void handleQuickStatus(selectedItem, STATUS_BADGE[selectedItem.status].next);
      } else if ((e.key === 'e' || e.key === 'Enter') && activeTab === 'shelf' && selectedItem) {
        e.preventDefault();
        setEditingItem(selectedItem);
        setReanalyzeOnOpen(false);
        setModalOpen(true);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user, modalOpen, helpOpen, ytAuthOpen, tgModalOpen, mobileShelfDrawer, mobileUserMenuOpen, activeTab, items, categories, selectedCategoryId, selectedItemId, selectedItem]);

  // Smoothly keep the arrow-selected shelf item visible inside the scroll container (desktop only)
  useEffect(() => {
    if (activeTab !== 'shelf' || !selectedItemId) return;
    if (!window.matchMedia('(min-width: 1024px)').matches) return;
    const el = document.querySelector(`[data-shelf-item-id="${selectedItemId}"]`);
    if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [activeTab, selectedItemId]);

  useBackButtonClose(mobileUserMenuOpen, () => setMobileUserMenuOpen(false));
  useBackButtonClose(
    modalOpen && typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches,
    () => {
      setModalOpen(false);
      setEditingItem(null);
      setReanalyzeOnOpen(false);
    }
  );

  async function handleQuickStatus(item: Item, nextStatus: ItemStatus) {
    try {
      const updated = await api.patchItemStatus(item.id, nextStatus);
      setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
    } catch {
      // ignore
    }
  }

  async function handleDelete(item: Item) {
    if (!confirm(`Удалить «${item.title}» с полки?`)) return;
    await api.deleteItem(item.id);
    setMobileInspectorOpen(false);
    await Promise.all([loadItems(), loadCategories()]);
  }

  function handleLogout() {
    setMobileUserMenuOpen(false);
    setMobileShelfDrawer(null);
    setMobileInspectorOpen(false);
    setToken(null);
    setUser(null);
    setActiveTab('shelf');
    setItems([]);
    setCategories([]);
  }

  function handleMobileSelectTab(tab: ActiveTab) {
    setMobileUserMenuOpen(false);
    setMobileShelfDrawer(null);
    setMobileInspectorOpen(false);
    if (tab === 'friends') {
      void loadMetaStatus();
    }
    if (tab !== activeTab) {
      window.scrollTo({ top: 0 });
    }
    setActiveTab(tab);
  }

  function previewMetadataLine(item: Item): string {
    const m = item.metadata || {};
    const parts: string[] = [];
    for (const key of ['year', 'rating', 'price', 'store', 'city', 'place_type', 'prep_time', 'author']) {
      const v = m[key];
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        parts.push(`${key}:${v}`);
      }
      if (parts.length >= 3) break;
    }
    return parts.join(' · ');
  }

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#0c0e14] flex items-center justify-center text-xs text-[#7dcfff]">
        &gt;&gt; initializing justashelf...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onSuccess={(u) => setUser(u)} />;
  }

  return (
    <div className="min-h-screen bg-[#0c0e14] text-[#c0caf5] flex flex-col">
      {/* Top TUI Command Bar */}
      <header className="border-b border-[#262b3d] bg-[#11131b] px-2 md:px-3 py-2 flex items-center justify-between gap-1.5 md:gap-2 md:flex-wrap sticky top-0 z-40">
        <div className="flex items-center gap-3 md:flex-wrap min-w-0">
          <button
            type="button"
            onClick={() => {
              setMobileUserMenuOpen(false);
              setActiveTab('shelf');
            }}
            className="text-xs font-bold tracking-normal md:tracking-wider text-[#7dcfff] border border-[#7dcfff]/50 px-1.5 md:px-2 py-0.5 bg-[#7dcfff]/10 cursor-pointer shrink-0"
          >
            JUSTASHELF
          </button>

          <nav className="hidden md:flex items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('shelf')}
              aria-current={activeTab === 'shelf' ? 'page' : undefined}
              title="Полка (1)"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs border cursor-pointer transition-colors ${
                activeTab === 'shelf'
                  ? 'border-[#7dcfff] bg-[#7dcfff]/12 text-[#7dcfff]'
                  : 'border-[#262b3d] text-[#7982a9] hover:text-[#c0caf5]'
              }`}
            >
              <Library
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={activeTab === 'shelf' ? 2.2 : 1.75}
                aria-hidden="true"
              />
              <span>полка</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('friends');
                void loadMetaStatus();
              }}
              aria-current={activeTab === 'friends' ? 'page' : undefined}
              title="Друзья (2)"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs border cursor-pointer transition-colors ${
                activeTab === 'friends'
                  ? 'border-[#7dcfff] bg-[#7dcfff]/12 text-[#7dcfff]'
                  : 'border-[#262b3d] text-[#7982a9] hover:text-[#c0caf5]'
              }`}
            >
              <Users
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={activeTab === 'friends' ? 2.2 : 1.75}
                aria-hidden="true"
              />
              <span>друзья</span>
              {incomingFriendCount > 0 && (
                <span className="text-[#f7768e] font-bold">({incomingFriendCount})</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('categories')}
              aria-current={activeTab === 'categories' ? 'page' : undefined}
              title="Категории (3)"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs border cursor-pointer transition-colors ${
                activeTab === 'categories'
                  ? 'border-[#7dcfff] bg-[#7dcfff]/12 text-[#7dcfff]'
                  : 'border-[#262b3d] text-[#7982a9] hover:text-[#c0caf5]'
              }`}
            >
              <LayoutGrid
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={activeTab === 'categories' ? 2.2 : 1.75}
                aria-hidden="true"
              />
              <span>категории</span>
            </button>
            {user.isAdmin && (
              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                aria-current={activeTab === 'admin' ? 'page' : undefined}
                title="Админ (4)"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs border cursor-pointer transition-colors ${
                  activeTab === 'admin'
                    ? 'border-[#bb9af7] bg-[#bb9af7]/15 text-[#bb9af7]'
                    : 'border-[#262b3d] text-[#bb9af7]/80 hover:border-[#bb9af7]/60 hover:text-[#bb9af7]'
                }`}
              >
                <Shield
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={activeTab === 'admin' ? 2.2 : 1.75}
                  aria-hidden="true"
                />
                <span>админ</span>
              </button>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-1.5 md:gap-2 md:flex-wrap shrink-0">
          {(aiStatus || telegramStatus) && (
            <div className="hidden md:flex items-center gap-1.5">
              {aiStatus && (
                <div
                  title={`${aiStatus.baseUrl} — ${aiStatus.message}`}
                  className="flex items-center gap-1.5 text-[0.72rem] px-2 py-1 border border-[#262b3d] bg-[#0c0e14]"
                >
                  <span className={aiStatus.available ? 'text-[#9ece6a]' : 'text-[#e0af68]'}>
                    {aiStatus.available ? '●' : '○'}
                  </span>
                  <span className="text-[#7982a9]">AI:</span>
                  <span className="text-[#c0caf5]">{aiStatus.model}</span>
                </div>
              )}
              {aiStatus?.canManageCookies && (
                <button
                  type="button"
                  onClick={() => setYtAuthOpen(true)}
                  title="Настройка YouTube cookies.txt для субтитров и Whisper-транскрибации"
                  className={`text-[0.72rem] px-2 py-1 border cursor-pointer transition-colors ${
                    aiStatus.youtubeCookiesConfigured
                      ? 'border-[#9ece6a]/50 bg-[#9ece6a]/10 text-[#9ece6a]'
                      : 'border-[#e0af68]/50 bg-[#e0af68]/10 text-[#e0af68] hover:border-[#7dcfff]'
                  }`}
                >
                  {aiStatus.youtubeCookiesConfigured ? '[YT: ✓]' : '[YT: auth]'}
                </button>
              )}
              {telegramStatus && (
                <button
                  type="button"
                  onClick={() => setTgModalOpen(true)}
                  title={
                    telegramStatus.linked
                      ? 'Telegram привязан — нажмите для управления или перепривязки'
                      : 'Получить одноразовый код для привязки Telegram-бота'
                  }
                  className={`text-[0.72rem] px-2 py-1 border cursor-pointer transition-colors ${
                    telegramStatus.linked
                      ? 'border-[#9ece6a]/50 bg-[#9ece6a]/10 text-[#9ece6a]'
                      : 'border-[#7dcfff]/50 bg-[#7dcfff]/10 text-[#7dcfff] hover:border-[#7dcfff]'
                  }`}
                >
                  {telegramStatus.linked ? '[Telegram: авторизован]' : '[получить код для Telegram]'}
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setMobileUserMenuOpen(false);
              setEditingItem(null);
              setReanalyzeOnOpen(false);
              setModalOpen(true);
            }}
            className="tui-btn tui-btn-primary py-1 px-1.5 md:px-3 font-semibold shrink-0"
          >
            <span className="md:hidden">+ добавить</span>
            <span className="hidden md:inline">[+ добавить (n)]</span>
          </button>

          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            title="Горячие клавиши (?)"
            className="hidden md:inline-flex tui-btn py-1 px-2 text-[#7982a9]"
          >
            [?]
          </button>

          <div className="hidden md:flex items-center gap-2 pl-2 border-l border-[#262b3d] text-xs">
            <button
              type="button"
              onClick={() => setAvatarModalOpen(true)}
              title="Изменить аватарку профиля"
              className="flex items-center gap-2 hover:opacity-90 cursor-pointer group"
            >
              <UserAvatar
                username={user.username}
                displayName={user.displayName}
                avatarUrl={user.avatarUrl}
                size="sm"
                className="group-hover:border-[#7dcfff] transition-colors"
              />
              <span className="text-[#73daca] group-hover:underline">@{user.username}</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="text-[#565f89] hover:text-[#f7768e] cursor-pointer text-[0.72rem]"
            >
              [exit]
            </button>
          </div>

          <MobileUserMenu
            user={user}
            open={mobileUserMenuOpen}
            activeTab={activeTab}
            categoriesCount={categories.length}
            aiStatus={aiStatus}
            telegramStatus={telegramStatus}
            onToggle={() => setMobileUserMenuOpen((v) => !v)}
            onClose={() => setMobileUserMenuOpen(false)}
            onOpenAvatar={() => setAvatarModalOpen(true)}
            onOpenCategories={() => handleMobileSelectTab('categories')}
            onOpenYtAuth={() => setYtAuthOpen(true)}
            onOpenTelegram={() => setTgModalOpen(true)}
            onOpenHelp={() => setHelpOpen(true)}
            onLogout={handleLogout}
          />
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 px-3 pt-3 sm:px-4 sm:pt-4 pb-[calc(76px+env(safe-area-inset-bottom))] md:pb-4 max-w-[1920px] w-full mx-auto">
        {activeTab === 'shelf' && (
          <>
            {/* Mobile / Tablet Slide-out Triggers for Shelves & Filters */}
            <div className="lg:hidden grid grid-cols-2 gap-2 mb-3">
              <button
                type="button"
                onClick={() => {
                  setMobileUserMenuOpen(false);
                  setMobileShelfDrawer('shelves');
                }}
                aria-expanded={mobileShelfDrawer === 'shelves'}
                className={`px-2.5 py-2 text-xs border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  selectedCategory || mobileShelfDrawer === 'shelves'
                    ? 'border-[#7dcfff] bg-[#7dcfff]/12 text-[#7dcfff]'
                    : 'border-[#262b3d] bg-[#11131b] text-[#c0caf5] active:border-[#7dcfff]'
                }`}
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  {selectedCategory ? (
                    <>
                      <span style={{ color: selectedCategory.accentColor }} className="shrink-0">
                        {selectedCategory.icon}
                      </span>
                      <span className="truncate">{selectedCategory.name}</span>
                    </>
                  ) : (
                    <>
                      <Layers className="w-3.5 h-3.5 text-[#7dcfff] shrink-0" />
                      <span className="truncate">shelves</span>
                    </>
                  )}
                </span>
                <span className="text-[0.7rem] text-[#565f89] shrink-0">[{categories.length}]</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileUserMenuOpen(false);
                  setMobileShelfDrawer('filters');
                }}
                aria-expanded={mobileShelfDrawer === 'filters'}
                className={`px-2.5 py-2 text-xs border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  activeFilterCount > 0 || mobileShelfDrawer === 'filters'
                    ? 'border-[#7dcfff] bg-[#7dcfff]/12 text-[#7dcfff]'
                    : 'border-[#262b3d] bg-[#11131b] text-[#c0caf5] active:border-[#7dcfff]'
                }`}
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#7dcfff] shrink-0" />
                  <span className="truncate">filters</span>
                </span>
                <span
                  className={`text-[0.7rem] shrink-0 ${
                    activeFilterCount > 0 ? 'text-[#7dcfff] font-bold' : 'text-[#565f89]'
                  }`}
                >
                  {activeFilterCount > 0 ? `[${activeFilterCount}]` : '[all]'}
                </span>
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Desktop Left Sidebar: Shelves, Status, Privacy, Tags */}
              <aside className="hidden lg:block lg:col-span-3 space-y-4">
                <TuiPanel title="shelves (←→)" rightLabel={`[${categories.length}]`}>
                  <ShelvesList
                    categories={categories}
                    selectedCategoryId={selectedCategoryId}
                    allItemsCount={items.length}
                    onSelectCategory={setSelectedCategoryId}
                  />
                </TuiPanel>

                <TuiPanel title="filters">
                  <FiltersPanel
                    selectedStatus={selectedStatus}
                    privacyFilter={privacyFilter}
                    selectedTag={selectedTag}
                    allTags={allTags}
                    onSelectStatus={setSelectedStatus}
                    onSelectPrivacy={setPrivacyFilter}
                    onSelectTag={setSelectedTag}
                  />
                </TuiPanel>
              </aside>

            {/* Middle: Search & Items List */}
            <div className="lg:col-span-5">
              <TuiPanel
                title={
                  selectedCategoryId
                    ? `items :: ${categories.find((c) => c.id === selectedCategoryId)?.slug || 'shelf'} (↑↓)`
                    : 'items :: all (↑↓)'
                }
                rightLabel={
                  <span>
                    {loadingItems ? '[loading...]' : `[${items.length} items]`}
                  </span>
                }
                active
              >
                {/* Search bar */}
                <div className="flex items-center gap-2 mb-3">
                  <div className="relative flex-1">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#565f89] text-xs select-none">
                      /
                    </span>
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="поиск по названию, описанию, тегам, полям..."
                      className="tui-input pl-6 text-xs"
                    />
                  </div>
                  {(searchQuery || selectedTag || selectedStatus || privacyFilter !== 'all') && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setSelectedTag(null);
                        setSelectedStatus(null);
                        setPrivacyFilter('all');
                      }}
                      className="tui-btn text-[0.72rem] py-1.5"
                    >
                      [reset]
                    </button>
                  )}
                </div>

                {items.length === 0 && !loadingItems ? (
                  <div className="border border-dashed border-[#262b3d] bg-[#0c0e14] py-12 px-4 text-center space-y-3">
                    <div className="text-xs text-[#565f89]">
                      Полка пуста. Нажмите <span className="text-[#7dcfff]">n</span> или кнопку ниже, чтобы добавить ссылку, скриншот или заметку.
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingItem(null);
                        setModalOpen(true);
                      }}
                      className="tui-btn tui-btn-primary"
                    >
                      [+ добавить первый объект]
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1.5 lg:max-h-[calc(100vh-250px)] lg:overflow-y-auto lg:pr-1">
                    {items.map((item) => {
                      const active = item.id === selectedItemId;
                      const st = STATUS_BADGE[item.status];
                      const metaSnippet = previewMetadataLine(item);
                      return (
                        <div
                          key={item.id}
                          data-shelf-item-id={item.id}
                          onClick={() => {
                            setSelectedItemId(item.id);
                            if (window.matchMedia('(max-width: 1023px)').matches) {
                              setMobileInspectorOpen(true);
                            }
                          }}
                          className={`border p-2.5 cursor-pointer transition-colors flex gap-2.5 items-start ${
                            active
                              ? 'border-[#262b3d] bg-[#0c0e14] active:border-[#7dcfff] active:bg-[#161925] lg:border-[#7dcfff] lg:bg-[#161925]'
                              : 'border-[#262b3d] bg-[#0c0e14] active:border-[#7dcfff] active:bg-[#161925] lg:hover:border-[#565f89]'
                          }`}
                        >
                          {/* Selection caret (desktop keyboard navigation only) */}
                          <span
                            className={`hidden lg:inline text-xs pt-0.5 select-none ${
                              active ? 'text-[#7dcfff]' : 'text-transparent'
                            }`}
                          >
                            ▸
                          </span>

                          {/* Optional Cover + Status underneath */}
                          {item.imageUrl && (
                            <div className="flex flex-col items-center gap-1 shrink-0">
                              <img
                                src={item.imageUrl}
                                alt=""
                                className="w-12 h-12 object-cover border border-[#262b3d] bg-[#090b10]"
                              />
                              <button
                                type="button"
                                title="Кликните, чтобы переключить статус"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleQuickStatus(item, st.next);
                                }}
                                style={{ color: st.color }}
                                className="text-[0.66rem] leading-tight hover:underline cursor-pointer"
                              >
                                {st.label}
                              </button>
                            </div>
                          )}

                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0 text-[0.72rem]">
                                <span style={{ color: item.categoryColor }} className="truncate">
                                  {item.categoryIcon} {item.categorySlug}
                                </span>
                                <span
                                  className="shrink-0"
                                  style={{ color: item.isPrivate ? '#f7768e' : '#565f89' }}
                                >
                                  {item.isPrivate ? '[LOCK]' : '[PUB]'}
                                </span>
                              </div>
                              {!item.imageUrl && (
                                <button
                                  type="button"
                                  title="Кликните, чтобы переключить статус"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleQuickStatus(item, st.next);
                                  }}
                                  style={{ color: st.color }}
                                  className="text-[0.72rem] hover:underline shrink-0 cursor-pointer"
                                >
                                  {st.label}
                                </button>
                              )}
                            </div>

                            <div className="text-xs font-semibold text-[#c0caf5] truncate">
                              {item.title}
                            </div>

                            {metaSnippet && (
                              <div className="text-[0.72rem] text-[#7982a9] truncate">
                                {metaSnippet}
                              </div>
                            )}

                            {item.tags.length > 0 && (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {item.tags.slice(0, 4).map((t) => (
                                  <span key={t} className="text-[0.68rem] text-[#565f89]">
                                    #{t}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </TuiPanel>
            </div>

            {/* Right: Desktop Inspector */}
            <div className="hidden lg:block lg:col-span-4">
              <ItemDetailPanel
                item={selectedItem}
                categories={categories}
                onStatusChange={handleQuickStatus}
                onEdit={(it) => {
                  setEditingItem(it);
                  setReanalyzeOnOpen(false);
                  setModalOpen(true);
                }}
                onReanalyze={(it) => {
                  setEditingItem(it);
                  setReanalyzeOnOpen(true);
                  setModalOpen(true);
                }}
                onDelete={handleDelete}
                onTagClick={(tag) => setSelectedTag(tag)}
              />
            </div>
            </div>

            {/* Mobile Inspector Overlay */}
            <MobileInspectorModal
              open={mobileInspectorOpen}
              item={selectedItem}
              categories={categories}
              disableEscape={modalOpen}
              onClose={() => setMobileInspectorOpen(false)}
              onStatusChange={handleQuickStatus}
              onEdit={(it) => {
                setEditingItem(it);
                setReanalyzeOnOpen(false);
                setModalOpen(true);
              }}
              onReanalyze={(it) => {
                setEditingItem(it);
                setReanalyzeOnOpen(true);
                setModalOpen(true);
              }}
              onDelete={handleDelete}
              onTagClick={(tag) => {
                setSelectedTag(tag);
                setMobileInspectorOpen(false);
              }}
            />

            {/* Mobile Slide-out Drawers */}
            <MobileSlideDrawer
              open={mobileShelfDrawer === 'shelves'}
              side="left"
              title="shelves"
              rightLabel={`[${categories.length}]`}
              onClose={() => setMobileShelfDrawer(null)}
            >
              <ShelvesList
                categories={categories}
                selectedCategoryId={selectedCategoryId}
                allItemsCount={items.length}
                onSelectCategory={(categoryId) => {
                  setSelectedCategoryId(categoryId);
                  setMobileShelfDrawer(null);
                }}
              />
            </MobileSlideDrawer>

            <MobileSlideDrawer
              open={mobileShelfDrawer === 'filters'}
              side="right"
              title="filters"
              rightLabel={activeFilterCount > 0 ? `[${activeFilterCount}]` : undefined}
              onClose={() => setMobileShelfDrawer(null)}
              footer={
                <div className="flex items-center gap-2">
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedStatus(null);
                        setPrivacyFilter('all');
                        setSelectedTag(null);
                      }}
                      className="tui-btn tui-btn-danger py-1.5 text-xs"
                    >
                      [сброс]
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setMobileShelfDrawer(null)}
                    className="flex-1 tui-btn tui-btn-primary py-1.5 text-xs justify-center"
                  >
                    {loadingItems ? '[загрузка...]' : `[показать (${items.length})]`}
                  </button>
                </div>
              }
            >
              <FiltersPanel
                selectedStatus={selectedStatus}
                privacyFilter={privacyFilter}
                selectedTag={selectedTag}
                allTags={allTags}
                onSelectStatus={setSelectedStatus}
                onSelectPrivacy={setPrivacyFilter}
                onSelectTag={setSelectedTag}
              />
            </MobileSlideDrawer>
          </>
        )}

        {activeTab === 'friends' && (
          <FriendsView
            onCloned={() => {
              void loadItems();
              void loadCategories();
            }}
            onCategoryCloned={() => {
              void loadCategories();
            }}
            onOpenCategory={(catId) => {
              setEditingCategoryId(catId);
              setActiveTab('categories');
            }}
          />
        )}

        {activeTab === 'categories' && (
          <CategoriesView
            categories={categories}
            initialSelectedId={editingCategoryId}
            onRefresh={loadCategories}
          />
        )}

        {activeTab === 'admin' && user.isAdmin && <AdminView />}
      </main>

      {/* Bottom TUI Status Footer (desktop only) */}
      <footer className="hidden md:flex border-t border-[#262b3d] bg-[#11131b] px-3 py-1.5 text-[0.72rem] text-[#565f89] flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3 flex-wrap">
          <span><b className="text-[#7982a9]">↑↓/jk</b>:объекты</span>
          <span><b className="text-[#7982a9]">←→/hl</b>:полки</span>
          <span><b className="text-[#7982a9]">Space</b>:статус</span>
          <span><b className="text-[#7982a9]">e/↵</b>:edit</span>
          <span><b className="text-[#7982a9]">n</b>:add</span>
          <span><b className="text-[#7982a9]">/</b>:search</span>
          <span><b className="text-[#7982a9]">{user.isAdmin ? '1-4' : '1-3'}</b>:tabs</span>
          <span><b className="text-[#7982a9]">?</b>:help</span>
        </div>
        <div>justashelf // system24 tui</div>
      </footer>

      {/* Fixed Mobile Bottom Navigation */}
      <MobileBottomNav
        activeTab={activeTab}
        isAdmin={user.isAdmin}
        incomingFriendCount={incomingFriendCount}
        onSelectTab={handleMobileSelectTab}
      />

      {/* Unified Add / Edit Modal */}
      {modalOpen && (
        <AddEditModal
          categories={categories}
          editItem={editingItem}
          defaultCategoryId={selectedCategoryId}
          autoReanalyze={reanalyzeOnOpen}
          onClose={() => {
            setModalOpen(false);
            setEditingItem(null);
            setReanalyzeOnOpen(false);
          }}
          onSaved={(saved) => {
            setModalOpen(false);
            setEditingItem(null);
            setReanalyzeOnOpen(false);
            setSelectedItemId(saved.id);
            setActiveTab('shelf');
            void Promise.all([loadItems(), loadCategories()]);
          }}
        />
      )}

      {helpOpen && <HelpModal isAdmin={user.isAdmin} onClose={() => setHelpOpen(false)} />}

      {ytAuthOpen && aiStatus && (
        <YouTubeAuthModal
          aiStatus={aiStatus}
          onUpdated={loadMetaStatus}
          onClose={() => setYtAuthOpen(false)}
        />
      )}

      {tgModalOpen && telegramStatus && (
        <TelegramLinkModal
          status={telegramStatus}
          onUpdated={loadMetaStatus}
          onClose={() => setTgModalOpen(false)}
        />
      )}

      {avatarModalOpen && (
        <AvatarModal
          user={user}
          onUpdated={(updated) => setUser(updated)}
          onClose={() => setAvatarModalOpen(false)}
        />
      )}
    </div>
  );
}
