import { useEffect, useState } from 'react';
import { Copy } from 'lucide-react';
import { api } from '../api';
import type { Category, FriendEntry, FriendsOverview, Item, UserSearchResult } from '../types';
import { ConfirmModal } from './ConfirmModal';
import { ItemDetailPanel } from './ItemDetailPanel';
import { MobileInspectorModal } from './MobileInspectorModal';
import { TuiPanel } from './TuiPanel';
import { UserAvatar } from './UserAvatar';

interface FriendsViewProps {
  onCloned: (item: Item) => void;
  onCategoryCloned?: (cat: Category) => void;
  onOpenCategory?: (catId: number) => void;
}

export function FriendsView({ onCloned, onCategoryCloned, onOpenCategory }: FriendsViewProps) {
  const [overview, setOverview] = useState<FriendsOverview>({
    friends: [],
    incomingRequests: [],
    outgoingRequests: [],
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<UserSearchResult[]>([]);
  const [selectedFriend, setSelectedFriend] = useState<FriendEntry | null>(null);
  const [friendCategories, setFriendCategories] = useState<Category[]>([]);
  const [friendItems, setFriendItems] = useState<Item[]>([]);
  const [selectedItem, setSelectedItem] = useState<Item | null>(null);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [modalCloneNotice, setModalCloneNotice] = useState('');
  const [catFilter, setCatFilter] = useState<number | null>(null);
  const [itemSearch, setItemSearch] = useState('');
  const [notice, setNotice] = useState('');
  const [lastClonedCategoryId, setLastClonedCategoryId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [cloning, setCloning] = useState(false);
  const [cloningCatId, setCloningCatId] = useState<number | null>(null);
  const [pendingRemove, setPendingRemove] = useState<{
    friendshipId: number;
    title: string;
    message: string;
    detail?: string;
    confirmLabel: string;
  } | null>(null);
  const [removing, setRemoving] = useState(false);

  async function loadOverview() {
    try {
      const data = await api.getFriends();
      setOverview(data);
      if (selectedFriend && !data.friends.some((f) => f.userId === selectedFriend.userId)) {
        setSelectedFriend(null);
        setFriendCategories([]);
        setFriendItems([]);
        setSelectedItem(null);
        setMobileInspectorOpen(false);
        setModalCloneNotice('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка загрузки друзей');
    }
  }

  useEffect(() => {
    void loadOverview();
  }, []);

  // Arrow-key navigation: ←/→ switches friends, ↑/↓ navigates friend's items
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (pendingRemove) return;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isTyping || e.ctrlKey || e.metaKey || e.altKey) return;

      if ((e.key === 'ArrowDown' || e.key === 'j') && friendItems.length > 0) {
        e.preventDefault();
        const idx = friendItems.findIndex((i) => i.id === selectedItem?.id);
        const next = friendItems[Math.min(friendItems.length - 1, idx + 1)] || friendItems[0];
        setSelectedItem(next);
      } else if ((e.key === 'ArrowUp' || e.key === 'k') && friendItems.length > 0) {
        e.preventDefault();
        const idx = friendItems.findIndex((i) => i.id === selectedItem?.id);
        const prev = friendItems[Math.max(0, idx - 1)] || friendItems[0];
        setSelectedItem(prev);
      } else if ((e.key === 'ArrowRight' || e.key === 'l') && overview.friends.length > 0) {
        e.preventDefault();
        const idx = overview.friends.findIndex((f) => f.userId === selectedFriend?.userId);
        const next = overview.friends[(idx + 1) % overview.friends.length];
        setSelectedFriend(next);
        setCatFilter(null);
        setItemSearch('');
      } else if ((e.key === 'ArrowLeft' || e.key === 'h') && overview.friends.length > 0) {
        e.preventDefault();
        const idx = overview.friends.findIndex((f) => f.userId === selectedFriend?.userId);
        const prev = overview.friends[(idx <= 0 ? overview.friends.length - 1 : idx - 1)];
        setSelectedFriend(prev);
        setCatFilter(null);
        setItemSearch('');
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [overview.friends, selectedFriend, friendItems, selectedItem, pendingRemove]);

  useEffect(() => {
    if (!selectedItem) return;
    if (!window.matchMedia('(min-width: 1024px)').matches) return;
    const el = document.querySelector(`[data-friend-item-id="${selectedItem.id}"]`);
    if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [selectedItem]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const res = await api.searchUsers(q);
        setSearchResults(res);
      } catch {
        setSearchResults([]);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [searchQuery]);

  // Load selected friend's categories
  useEffect(() => {
    if (!selectedFriend) {
      setFriendCategories([]);
      return;
    }
    let cancelled = false;
    async function loadCats() {
      try {
        const cats = await api.listFriendCategories(selectedFriend!.userId);
        if (!cancelled) setFriendCategories(cats);
      } catch {
        if (!cancelled) setFriendCategories([]);
      }
    }
    void loadCats();
    return () => {
      cancelled = true;
    };
  }, [selectedFriend]);

  useEffect(() => {
    if (!selectedFriend) return;
    let cancelled = false;
    async function load() {
      try {
        const items = await api.listFriendItems(selectedFriend!.userId, {
          categoryId: catFilter,
          q: itemSearch,
        });
        if (!cancelled) {
          setFriendItems(items);
          setSelectedItem(items[0] || null);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Ошибка загрузки полки друга');
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [selectedFriend, catFilter, itemSearch]);

  async function handleSendRequest(username: string) {
    setError('');
    setNotice('');
    try {
      await api.sendFriendRequest(username);
      setNotice(`Заявка пользователю @${username} отправлена`);
      setSearchQuery('');
      setSearchResults([]);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось отправить заявку');
    }
  }

  async function handleAccept(friendshipId: number) {
    setError('');
    try {
      await api.acceptFriendRequest(friendshipId);
      setNotice('Заявка в друзья принята');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка подтверждения');
    }
  }

  async function confirmRemoveFriendship() {
    if (!pendingRemove) return;
    setRemoving(true);
    setError('');
    try {
      await api.removeFriendship(pendingRemove.friendshipId);
      setPendingRemove(null);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка удаления');
      setPendingRemove(null);
    } finally {
      setRemoving(false);
    }
  }

  async function handleClone(item: Item) {
    if (!selectedFriend) return;
    setCloning(true);
    setError('');
    setLastClonedCategoryId(null);
    try {
      const cloned = await api.cloneFriendItem(selectedFriend.userId, item.id);
      const msg = `«${cloned.title}» сохранено на вашу полку`;
      setNotice(msg);
      setModalCloneNotice(msg);
      onCloned(cloned);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось скопировать');
    } finally {
      setCloning(false);
    }
  }

  async function handleCloneCategory(cat: Category) {
    if (!selectedFriend) return;
    setCloningCatId(cat.id);
    setError('');
    setNotice('');
    try {
      const cloned = await api.cloneFriendCategory(selectedFriend.userId, cat.id);
      setLastClonedCategoryId(cloned.id);
      setNotice(`Категория «${cloned.name}» скопирована к вам — можно свободно редактировать!`);
      onCategoryCloned?.(cloned);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось скопировать категорию');
    } finally {
      setCloningCatId(null);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Left column: Friends & requests */}
      <div className="lg:col-span-4 space-y-4">
        <TuiPanel title="find :: users">
          <div className="flex gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="логин друга (от 2 символов)..."
              className="tui-input text-xs"
            />
            {searchQuery.trim().length >= 3 && (
              <button
                type="button"
                onClick={() => handleSendRequest(searchQuery.trim())}
                className="tui-btn tui-btn-primary text-xs"
              >
                [+ add]
              </button>
            )}
          </div>

          {searchResults.length > 0 && (
            <div className="mt-2 border border-[#262b3d] divide-y divide-[#262b3d]">
              {searchResults.map((u) => (
                <div key={u.id} className="px-2.5 py-2 flex items-center justify-between gap-2 text-xs bg-[#0c0e14]">
                  <div className="flex items-center gap-2 min-w-0">
                    <UserAvatar username={u.username} displayName={u.displayName} avatarUrl={u.avatarUrl} size="sm" />
                    <div className="min-w-0">
                      <div className="text-[#c0caf5] truncate">@{u.username}</div>
                      {u.displayName && u.displayName !== u.username && (
                        <div className="text-[0.72rem] text-[#565f89] truncate">{u.displayName}</div>
                      )}
                    </div>
                  </div>
                  {u.relation === 'NONE' ? (
                    <button
                      type="button"
                      onClick={() => handleSendRequest(u.username)}
                      className="tui-btn tui-btn-primary py-1 text-[0.72rem]"
                    >
                      [+ добавить]
                    </button>
                  ) : (
                    <span className="text-[0.72rem] text-[#7982a9]">[{u.relation.toLowerCase()}]</span>
                  )}
                </div>
              ))}
            </div>
          )}

          {notice && (
            <div className="mt-2 border border-[#9ece6a]/50 bg-[#9ece6a]/10 text-[#9ece6a] px-2 py-1.5 text-xs flex flex-wrap items-center justify-between gap-2">
              <span>✓ {notice}</span>
              {lastClonedCategoryId && onOpenCategory && (
                <button
                  type="button"
                  onClick={() => onOpenCategory(lastClonedCategoryId)}
                  className="text-[#7dcfff] hover:underline font-semibold cursor-pointer shrink-0"
                >
                  [редактировать →]
                </button>
              )}
            </div>
          )}
          {error && (
            <div className="mt-2 border border-[#f7768e]/50 bg-[#f7768e]/10 text-[#f7768e] px-2 py-1.5 text-xs">
              ! {error}
            </div>
          )}
        </TuiPanel>

        {overview.incomingRequests.length > 0 && (
          <TuiPanel
            title="requests :: incoming"
            rightLabel={`[${overview.incomingRequests.length}]`}
            active
          >
            <div className="space-y-2">
              {overview.incomingRequests.map((req) => (
                <div
                  key={req.friendshipId}
                  className="border border-[#262b3d] bg-[#0c0e14] p-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <UserAvatar username={req.username} displayName={req.displayName} avatarUrl={req.avatarUrl} size="sm" />
                    <div className="min-w-0">
                      <div className="text-[#c0caf5] font-semibold truncate">@{req.username}</div>
                      <div className="text-[0.72rem] text-[#565f89] truncate">{req.displayName}</div>
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleAccept(req.friendshipId)}
                      className="tui-btn tui-btn-success py-1 text-[0.72rem]"
                    >
                      [принять]
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingRemove({
                          friendshipId: req.friendshipId,
                          title: 'confirm :: decline',
                          message: `Отклонить заявку в друзья от @${req.username}?`,
                          detail:
                            req.displayName && req.displayName !== req.username
                              ? req.displayName
                              : undefined,
                          confirmLabel: '[отклонить]',
                        })
                      }
                      className="tui-btn tui-btn-danger py-1 text-[0.72rem]"
                    >
                      [×]
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </TuiPanel>
        )}

        <TuiPanel title="friends :: list (←→)" rightLabel={`[${overview.friends.length}]`}>
          {overview.friends.length === 0 ? (
            <div className="text-xs text-[#565f89] py-4 text-center">
              Пока нет друзей. Найдите пользователя по логину выше.
            </div>
          ) : (
            <div className="space-y-1.5">
              {overview.friends.map((f) => {
                const isSelected = selectedFriend?.userId === f.userId;
                return (
                  <div
                    key={f.friendshipId}
                    onClick={() => {
                      setSelectedFriend(f);
                      setCatFilter(null);
                      setItemSearch('');
                      setMobileInspectorOpen(false);
                      setModalCloneNotice('');
                    }}
                    className={`border p-2.5 cursor-pointer flex items-center justify-between gap-2 transition-colors ${
                      isSelected
                        ? 'border-[#7dcfff] bg-[#7dcfff]/10'
                        : 'border-[#262b3d] bg-[#0c0e14] hover:border-[#565f89]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserAvatar
                        username={f.username}
                        displayName={f.displayName}
                        avatarUrl={f.avatarUrl}
                        size="md"
                        className={isSelected ? 'border-[#7dcfff]' : ''}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#c0caf5] truncate">
                          @{f.username}
                        </div>
                        <div className="text-[0.72rem] text-[#73daca]">
                          {f.publicItemCount} публичных объектов
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPendingRemove({
                          friendshipId: f.friendshipId,
                          title: 'confirm :: remove friend',
                          message: `Удалить @${f.username} из друзей?`,
                          detail:
                            f.displayName && f.displayName !== f.username
                              ? `${f.displayName} — доступ к публичным полкам друг друга будет закрыт.`
                              : 'Доступ к публичным полкам друг друга будет закрыт.',
                          confirmLabel: '[да, удалить]',
                        });
                      }}
                      title="Удалить из друзей"
                      className="text-[0.72rem] text-[#565f89] hover:text-[#f7768e] px-1 cursor-pointer"
                    >
                      [rm]
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {overview.outgoingRequests.length > 0 && (
            <div className="mt-4 pt-3 border-t border-[#262b3d] space-y-1.5">
              <div className="text-[0.68rem] uppercase text-[#565f89]">исходящие заявки</div>
              {overview.outgoingRequests.map((req) => (
                <div
                  key={req.friendshipId}
                  className="flex items-center justify-between text-xs text-[#7982a9]"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <UserAvatar username={req.username} displayName={req.displayName} avatarUrl={req.avatarUrl} size="xs" />
                    <span className="truncate">@{req.username} [pending]</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setPendingRemove({
                        friendshipId: req.friendshipId,
                        title: 'confirm :: cancel',
                        message: `Отменить исходящую заявку для @${req.username}?`,
                        confirmLabel: '[отменить заявку]',
                      })
                    }
                    className="text-[0.72rem] text-[#565f89] hover:text-[#f7768e] cursor-pointer"
                  >
                    [cancel]
                  </button>
                </div>
              ))}
            </div>
          )}
        </TuiPanel>
      </div>

      {/* Middle: Friend's Public Shelf */}
      <div className="lg:col-span-5">
        <TuiPanel
          title={selectedFriend ? `shelf :: @${selectedFriend.username} (↑↓)` : 'friend shelf (↑↓)'}
          rightLabel={selectedFriend ? `[${friendItems.length} public]` : '[select friend]'}
          active={Boolean(selectedFriend)}
        >
          {!selectedFriend ? (
            <div className="text-xs text-[#565f89] py-12 text-center">
              Выберите друга слева, чтобы посмотреть его публичные полки (приватные объекты скрыты).
            </div>
          ) : (
            <div className="space-y-3">
              {/* Friend's Categories Strip with Copy-to-My-Account Button */}
              {friendCategories.length > 0 && (
                <div className="border border-[#262b3d] bg-[#0c0e14] p-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[0.68rem] uppercase text-[#565f89]">
                    <span className="inline-flex items-center gap-1.5">
                      <UserAvatar
                        username={selectedFriend.username}
                        displayName={selectedFriend.displayName}
                        avatarUrl={selectedFriend.avatarUrl}
                        size="xs"
                      />
                      <span>полки @{selectedFriend.username}</span>
                    </span>
                    <span>скопируйте понравившуюся себе</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCatFilter(null)}
                      className={`px-2 py-1 border text-[0.72rem] cursor-pointer transition-colors ${
                        catFilter === null
                          ? 'border-[#7dcfff] bg-[#7dcfff]/12 text-[#7dcfff]'
                          : 'border-[#262b3d] bg-[#11131b] text-[#7982a9] hover:border-[#565f89]'
                      }`}
                    >
                      все
                    </button>
                    {friendCategories.map((c) => {
                      const active = catFilter === c.id;
                      const isCloningThis = cloningCatId === c.id;
                      return (
                        <div
                          key={c.id}
                          className={`inline-flex items-center border transition-colors ${
                            active
                              ? 'border-[#7dcfff] bg-[#7dcfff]/12'
                              : 'border-[#262b3d] bg-[#11131b] hover:border-[#565f89]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setCatFilter(active ? null : c.id)}
                            title={c.description || c.name}
                            className="px-2 py-1 text-[0.72rem] flex items-center gap-1.5 cursor-pointer"
                          >
                            <span style={{ color: c.accentColor }}>{c.icon}</span>
                            <span className={active ? 'text-[#c0caf5] font-semibold' : 'text-[#a9b1d6]'}>
                              {c.name}
                            </span>
                            <span className="text-[#565f89]">({c.itemCount})</span>
                          </button>
                          <button
                            type="button"
                            disabled={isCloningThis}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleCloneCategory(c);
                            }}
                            title={`Скопировать категорию «${c.name}» (${c.fieldSchema.length} полей) к себе`}
                            className="px-1.5 py-1 border-l border-[#262b3d] text-[#7982a9] hover:text-[#73daca] hover:bg-[#73daca]/10 cursor-pointer flex items-center gap-1 text-[0.68rem]"
                          >
                            <Copy className="w-3 h-3 shrink-0" />
                            <span>{isCloningThis ? '...' : '+'}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={itemSearch}
                  onChange={(e) => setItemSearch(e.target.value)}
                  placeholder="поиск по полке друга..."
                  className="tui-input text-xs flex-1 min-w-[160px]"
                />
              </div>

              {friendItems.length === 0 ? (
                <div className="text-xs text-[#565f89] py-8 text-center">
                  На публичной полке пока пусто.
                </div>
              ) : (
                <div className="space-y-1.5 lg:max-h-[calc(100vh-265px)] lg:overflow-y-auto lg:pr-1">
                  {friendItems.map((item) => {
                    const active = selectedItem?.id === item.id;
                    return (
                      <div
                        key={item.id}
                        data-friend-item-id={item.id}
                        onClick={() => {
                          setSelectedItem(item);
                          setModalCloneNotice('');
                          if (window.matchMedia('(max-width: 1023px)').matches) {
                            setMobileInspectorOpen(true);
                          }
                        }}
                        className={`border p-2.5 cursor-pointer flex gap-2.5 items-start transition-colors ${
                          active
                            ? 'border-[#262b3d] bg-[#0c0e14] active:border-[#7dcfff] active:bg-[#161925] lg:border-[#7dcfff] lg:bg-[#161925]'
                            : 'border-[#262b3d] bg-[#0c0e14] active:border-[#7dcfff] active:bg-[#161925] lg:hover:border-[#565f89]'
                        }`}
                      >
                        {item.imageUrl && (
                          <img
                            src={item.imageUrl}
                            alt=""
                            className="w-12 h-12 object-cover border border-[#262b3d] shrink-0"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 text-[0.72rem]">
                            <span style={{ color: item.categoryColor }}>
                              {item.categoryIcon} {item.categorySlug}
                            </span>
                          </div>
                          <div className="text-xs font-semibold text-[#c0caf5] truncate">
                            {item.title}
                          </div>
                          {item.summary && (
                            <div className="text-[0.72rem] text-[#7982a9] line-clamp-1">
                              {item.summary}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </TuiPanel>
      </div>

      {/* Right: Desktop Inspector */}
      <div className="hidden lg:block lg:col-span-3">
        <ItemDetailPanel
          item={selectedItem}
          categories={friendCategories}
          readOnly
          onClone={handleClone}
          cloning={cloning}
        />
      </div>

      {/* Mobile Inspector Overlay */}
      <MobileInspectorModal
        open={mobileInspectorOpen}
        item={selectedItem}
        categories={friendCategories}
        readOnly
        cloning={cloning}
        notice={modalCloneNotice}
        onClose={() => {
          setMobileInspectorOpen(false);
          setModalCloneNotice('');
        }}
        onClone={handleClone}
      />

      {/* TUI Confirm Modal for Removing Friends / Requests */}
      <ConfirmModal
        open={Boolean(pendingRemove)}
        title={pendingRemove?.title}
        message={pendingRemove?.message || ''}
        detail={pendingRemove?.detail}
        confirmLabel={pendingRemove?.confirmLabel}
        busy={removing}
        onConfirm={() => void confirmRemoveFriendship()}
        onCancel={() => setPendingRemove(null)}
      />
    </div>
  );
}
