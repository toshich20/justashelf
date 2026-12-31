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
import { YouTubeAuthModal } from './components/YouTubeAuthModal';
import type { ActiveTab, AiStatus, Category, Item, ItemStatus, TelegramStatus, UiTheme, UserProfile } from './types';
import { useBackButtonClose } from './utils/backNavigation';
import {
  applyAccentColor,
  applyTheme,
  applyUserAppearance,
  clearCachedTheme,
  normalizeAccentColor,
  normalizeTheme,
} from './utils/theme';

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
  const [savingTheme, setSavingTheme] = useState(false);
  const [savingAccent, setSavingAccent] = useState(false);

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
        applyUserAppearance(profile.theme, profile.accentColor);
      } catch {
        setToken(null);
        clearCachedTheme();
      } finally {
        setAuthChecked(true);
      }
    }
    void initAuth();
  }, []);

  // Keep DOM theme & accent color in sync with authenticated user profile
  useEffect(() => {
    if (user) {
      applyUserAppearance(user.theme, user.accentColor);
    } else if (authChecked) {
      clearCachedTheme();
    }
  }, [user, authChecked]);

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
        setMobileUserMenuOpen(false);
        setHelpOpen((v) => !v);
      } else if (e.key === 'n') {
        e.preventDefault();
        setMobileUserMenuOpen(false);
        setEditingItem(null);
        setReanalyzeOnOpen(false);
        setModalOpen(true);
      } else if (e.key === '1') {
        setMobileUserMenuOpen(false);
        setActiveTab('shelf');
      } else if (e.key === '2') {
        setMobileUserMenuOpen(false);
        setActiveTab('friends');
      } else if (e.key === '3') {
        setMobileUserMenuOpen(false);
        setActiveTab('categories');
      } else if (e.key === '4' && user?.isAdmin) {
        setMobileUserMenuOpen(false);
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

  useBackButtonClose(
    mobileUserMenuOpen && typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches,
    () => setMobileUserMenuOpen(false)
  );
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

  async function handleChangeTheme(nextTheme: UiTheme) {
    if (!user || normalizeTheme(user.theme) === nextTheme || savingTheme) return;
    const prevTheme = normalizeTheme(user.theme);
    setSavingTheme(true);
    setUser((prev) => (prev ? { ...prev, theme: nextTheme } : prev));
    applyTheme(nextTheme);
    try {
      const updated = await api.updateTheme(nextTheme);
      setUser(updated);
      applyTheme(updated.theme);
    } catch {
      setUser((prev) => (prev ? { ...prev, theme: prevTheme } : prev));
      applyTheme(prevTheme);
    } finally {
      setSavingTheme(false);
    }
  }

  async function handleChangeAccentColor(nextAccent: string | null) {
    if (!user || savingAccent) return;
    const normalizedNext = normalizeAccentColor(nextAccent);
    const prevAccent = normalizeAccentColor(user.accentColor);
    if (normalizedNext === prevAccent) return;
    setSavingAccent(true);
    setUser((prev) => (prev ? { ...prev, accentColor: normalizedNext } : prev));
    applyAccentColor(normalizedNext);
    try {
      const updated = await api.updateAccentColor(normalizedNext);
      setUser(updated);
      applyAccentColor(updated.accentColor);
    } catch {
      setUser((prev) => (prev ? { ...prev, accentColor: prevAccent } : prev));
      applyAccentColor(prevAccent);
    } finally {
      setSavingAccent(false);
    }
  }

  function handleLogout() {
    setMobileUserMenuOpen(false);
    setMobileShelfDrawer(null);
    setMobileInspectorOpen(false);
    setToken(null);
    clearCachedTheme();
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
      <div className="min-h-screen bg-canvas flex items-center justify-center text-xs text-accent">
        &gt;&gt; initializing justashelf...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        onSuccess={(u) => {
          applyUserAppearance(u.theme, u.accentColor);
          setUser(u);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      {/* Top TUI Command Bar */}
      <header className="border-b border-line bg-panel px-2 md:px-3 py-2 flex items-center justify-between gap-1.5 md:gap-2 md:flex-wrap sticky top-0 z-40">
        <div className="flex items-center gap-3 md:flex-wrap min-w-0">
          <button
            type="button"
            onClick={() => {
              setMobileUserMenuOpen(false);
              setActiveTab('shelf');
            }}
            className="text-xs font-bold tracking-normal md:tracking-wider text-accent border border-accent/50 rounded-ctrl px-1.5 md:px-2 py-0.5 bg-accent/10 cursor-pointer shrink-0"
          >
            JUSTASHELF
          </button>

          <nav className="hidden md:flex items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('shelf')}
              aria-current={activeTab === 'shelf' ? 'page' : undefined}
              title="Полка (1)"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs border rounded-ctrl cursor-pointer transition-colors ${
                activeTab === 'shelf'
                  ? 'border-accent bg-accent/12 text-accent'
                  : 'border-line text-ink-dim hover:text-ink hover:border-line-strong'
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
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs border rounded-ctrl cursor-pointer transition-colors ${
                activeTab === 'friends'
                  ? 'border-accent bg-accent/12 text-accent'
                  : 'border-line text-ink-dim hover:text-ink hover:border-line-strong'
              }`}
            >
              <Users
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={activeTab === 'friends' ? 2.2 : 1.75}
                aria-hidden="true"
              />
              <span>друзья</span>
              {incomingFriendCount > 0 && (
                <span className="text-danger font-bold">({incomingFriendCount})</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('categories')}
              aria-current={activeTab === 'categories' ? 'page' : undefined}
              title="Категории (3)"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs border rounded-ctrl cursor-pointer transition-colors ${
                activeTab === 'categories'
                  ? 'border-accent bg-accent/12 text-accent'
                  : 'border-line text-ink-dim hover:text-ink hover:border-line-strong'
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
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs border rounded-ctrl cursor-pointer transition-colors ${
                  activeTab === 'admin'
                    ? 'border-admin bg-admin/15 text-admin'
                    : 'border-line text-admin/80 hover:border-admin/60 hover:text-admin'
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

        <div className="flex items-center gap-1.5 md:gap-2 shrink-0">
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

          <MobileUserMenu
            user={user}
            open={mobileUserMenuOpen}
            activeTab={activeTab}
            categoriesCount={categories.length}
            aiStatus={aiStatus}
            telegramStatus={telegramStatus}
            savingTheme={savingTheme}
            savingAccent={savingAccent}
            onToggle={() => setMobileUserMenuOpen((v) => !v)}
            onClose={() => setMobileUserMenuOpen(false)}
            onOpenAvatar={() => setAvatarModalOpen(true)}
            onChangeTheme={(nextTheme) => void handleChangeTheme(nextTheme)}
            onChangeAccentColor={(nextAccent) => void handleChangeAccentColor(nextAccent)}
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
                className={`px-2.5 py-2 text-xs border rounded-ctrl flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  selectedCategory || mobileShelfDrawer === 'shelves'
                    ? 'border-accent bg-accent/12 text-accent'
                    : 'border-line bg-panel text-ink active:border-accent'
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
                      <Layers className="w-3.5 h-3.5 text-accent shrink-0" />
                      <span className="truncate">shelves</span>
                    </>
                  )}
                </span>
                <span className="text-[0.7rem] text-ink-muted shrink-0">[{categories.length}]</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileUserMenuOpen(false);
                  setMobileShelfDrawer('filters');
                }}
                aria-expanded={mobileShelfDrawer === 'filters'}
                className={`px-2.5 py-2 text-xs border rounded-ctrl flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  activeFilterCount > 0 || mobileShelfDrawer === 'filters'
                    ? 'border-accent bg-accent/12 text-accent'
                    : 'border-line bg-panel text-ink active:border-accent'
                }`}
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-accent shrink-0" />
                  <span className="truncate">filters</span>
                </span>
                <span
                  className={`text-[0.7rem] shrink-0 ${
                    activeFilterCount > 0 ? 'text-accent font-bold' : 'text-ink-muted'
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
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted text-xs select-none">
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
                  <div className="border border-dashed border-line rounded-card bg-canvas py-12 px-4 text-center space-y-3">
                    <div className="text-xs text-ink-muted">
                      Полка пуста. Нажмите <span className="text-accent">n</span> или кнопку ниже, чтобы добавить ссылку, скриншот или заметку.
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
                          className={`border rounded-card p-2.5 cursor-pointer transition-colors flex gap-2.5 items-start ${
                            active
                              ? 'border-line bg-canvas active:border-accent active:bg-elevated lg:border-accent lg:bg-elevated'
                              : 'border-line bg-canvas active:border-accent active:bg-elevated lg:hover:border-line-strong'
                          }`}
                        >
                          {/* Selection caret (desktop keyboard navigation only) */}
                          <span
                            className={`hidden lg:inline text-xs pt-0.5 select-none ${
                              active ? 'text-accent' : 'text-transparent'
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
                                className="w-12 h-12 object-cover border border-line rounded-chip bg-deep"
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
                                  className={`shrink-0 ${item.isPrivate ? 'text-danger' : 'text-ink-muted'}`}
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

                            <div className="text-xs font-semibold text-ink truncate">
                              {item.title}
                            </div>

                            {metaSnippet && (
                              <div className="text-[0.72rem] text-ink-dim truncate">
                                {metaSnippet}
                              </div>
                            )}

                            {item.tags.length > 0 && (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {item.tags.slice(0, 4).map((t) => (
                                  <span key={t} className="text-[0.68rem] text-ink-muted">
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
      <footer className="hidden md:flex border-t border-line bg-panel px-3 py-1.5 text-[0.72rem] text-ink-muted flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3 flex-wrap">
          <span><b className="text-ink-dim">↑↓/jk</b>:объекты</span>
          <span><b className="text-ink-dim">←→/hl</b>:полки</span>
          <span><b className="text-ink-dim">Space</b>:статус</span>
          <span><b className="text-ink-dim">e/↵</b>:edit</span>
          <span><b className="text-ink-dim">n</b>:add</span>
          <span><b className="text-ink-dim">/</b>:search</span>
          <span><b className="text-ink-dim">{user.isAdmin ? '1-4' : '1-3'}</b>:tabs</span>
          <span><b className="text-ink-dim">?</b>:help</span>
        </div>
        <div>
          {normalizeTheme(user.theme) === 'polinni_light'
            ? 'justashelf // polinni light'
            : normalizeTheme(user.theme) === 'polinni_dark'
            ? 'justashelf // polinni dark'
            : 'justashelf // system24 tui'}
        </div>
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
