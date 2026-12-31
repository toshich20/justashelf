import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import type { AdminOverview, AdminUserRow, ItemStatus } from '../types';
import { TuiPanel } from './TuiPanel';
import { UserAvatar } from './UserAvatar';

type UserSortKey = 'id' | 'items' | 'media' | 'activity' | 'created';

const STATUS_META: Record<ItemStatus, { label: string; color: string }> = {
  SAVED: { label: 'saved', color: 'var(--accent-primary)' },
  ARCHIVED: { label: 'archived', color: 'var(--text-muted)' },
};

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  const decimals = idx === 0 ? 0 : val >= 100 ? 0 : val >= 10 ? 1 : 2;
  return `${val.toFixed(decimals)} ${units[idx]}`;
}

function formatUptime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0s';
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDateShort(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
  });
}

function formatRelative(iso?: string | null): string {
  if (!iso) return 'нет активности';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (diffSec < 60) return 'только что';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} мин назад`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} ч назад`;
  const days = Math.floor(diffSec / 86400);
  if (days < 30) return `${days} дн назад`;
  return formatDateShort(iso);
}

function formatShortDay(ymd: string): string {
  const parts = ymd.split('-');
  if (parts.length !== 3) return ymd;
  return `${parts[2]}.${parts[1]}`;
}

export function AdminView() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  // User table controls
  const [userFilter, setUserFilter] = useState('');
  const [sortBy, setSortBy] = useState<UserSortKey>('items');
  const [sortDesc, setSortDesc] = useState(true);

  const loadOverview = useCallback(async (isInitial = false) => {
    if (isInitial) setLoading(true);
    else setRefreshing(true);
    setError('');
    try {
      const res = await api.adminOverview();
      setData(res);
      setLastUpdated(new Date().toISOString());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось загрузить статистику');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview(true);
  }, [loadOverview]);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(() => {
      void loadOverview(false);
    }, 30000);
    return () => clearInterval(id);
  }, [autoRefresh, loadOverview]);

  async function handleCleanupOrphans() {
    if (!data || data.storage.cleanableOrphanCount === 0) return;
    const ok = confirm(
      `Удалить ${data.storage.cleanableOrphanCount} неиспользуемых файлов старше 1 часа (${formatBytes(
        data.storage.cleanableOrphanBytes
      )}) из ${data.storage.uploadDir}?`
    );
    if (!ok) return;

    setCleaning(true);
    setNotice('');
    setError('');
    try {
      const res = await api.adminCleanupOrphans();
      setNotice(`Очищено файлов: ${res.deletedFiles}, освобождено: ${formatBytes(res.freedBytes)}`);
      await loadOverview(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось очистить файлы');
    } finally {
      setCleaning(false);
    }
  }

  function handleSort(nextKey: UserSortKey) {
    if (sortBy === nextKey) {
      setSortDesc((v) => !v);
    } else {
      setSortBy(nextKey);
      setSortDesc(nextKey !== 'id');
    }
  }

  const filteredUsers = useMemo(() => {
    if (!data) return [];
    const q = userFilter.trim().toLowerCase();
    const list = q
      ? data.users.filter(
          (u) =>
            u.username.toLowerCase().includes(q) ||
            (u.displayName || '').toLowerCase().includes(q) ||
            (u.telegramUsername || '').toLowerCase().includes(q)
        )
      : [...data.users];

    list.sort((a: AdminUserRow, b: AdminUserRow) => {
      let cmp = 0;
      if (sortBy === 'id') cmp = a.id - b.id;
      else if (sortBy === 'items') cmp = a.totalItems - b.totalItems;
      else if (sortBy === 'media') cmp = a.mediaBytes - b.mediaBytes;
      else if (sortBy === 'created') {
        cmp = new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
      } else if (sortBy === 'activity') {
        cmp = new Date(a.lastItemAt || 0).getTime() - new Date(b.lastItemAt || 0).getTime();
      }
      return sortDesc ? -cmp : cmp;
    });
    return list;
  }, [data, userFilter, sortBy, sortDesc]);

  if (loading && !data) {
    return (
      <div className="border border-line rounded-panel bg-panel py-16 text-center text-xs text-accent">
        &gt;&gt; loading admin telemetry...
      </div>
    );
  }

  if (error && !data) {
    return (
      <TuiPanel title="admin :: error" active>
        <div className="space-y-3 text-xs">
          <div className="text-danger">Ошибка загрузки: {error}</div>
          <button type="button" onClick={() => void loadOverview(true)} className="tui-btn tui-btn-primary">
            [повторить]
          </button>
        </div>
      </TuiPanel>
    );
  }

  if (!data) return null;

  const { summary, itemsByStatus, topCategories, dailyActivity, database, storage, system } = data;
  const maxDailyItems = Math.max(1, ...dailyActivity.map((d) => d.itemsCreated));
  const maxTableBytes = Math.max(1, ...database.tables.map((t) => t.totalBytes));
  const maxCatItems = Math.max(1, ...topCategories.map((c) => c.itemCount));
  const diskPct = storage.diskTotalBytes > 0 ? Math.min(100, (storage.diskUsedBytes / storage.diskTotalBytes) * 100) : 0;
  const heapPct = system.jvmHeapMaxBytes > 0 ? Math.min(100, (system.jvmHeapUsedBytes / system.jvmHeapMaxBytes) * 100) : 0;
  const avgItemsPerUser = summary.totalUsers > 0 ? (summary.totalItems / summary.totalUsers).toFixed(1) : '0';

  return (
    <div className="space-y-4">
      {/* Admin Control Strip */}
      <div className="border border-admin/50 rounded-panel bg-panel px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="px-1.5 py-0.5 border border-admin/60 rounded-chip bg-admin/15 text-admin font-bold">
            ADMIN CONSOLE
          </span>
          <span className="text-ok">● online</span>
          <span className="text-ink-dim">
            uptime: <b className="text-ink">{formatUptime(system.jvmUptimeSeconds)}</b>
          </span>
          <span className="text-ink-dim hidden sm:inline">
            pg: <b className="text-ink">{database.postgresVersion.split(' ')[0]}</b>
          </span>
          {lastUpdated && (
            <span className="text-ink-muted hidden md:inline">
              обновлено: {formatDateTime(lastUpdated)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`tui-btn py-1 text-[0.72rem] ${
              autoRefresh ? 'border-ok text-ok bg-ok/10' : 'text-ink-dim'
            }`}
          >
            {autoRefresh ? '[● auto 30s]' : '[○ auto 30s]'}
          </button>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadOverview(false)}
            className="tui-btn tui-btn-primary py-1 text-[0.72rem]"
          >
            {refreshing ? '[обновление...]' : '[↻ обновить]'}
          </button>
        </div>
      </div>

      {error && (
        <div className="border border-danger/60 rounded-ctrl bg-danger/10 px-3 py-2 text-xs text-danger">
          ! {error}
        </div>
      )}
      {notice && (
        <div className="border border-ok/60 rounded-ctrl bg-ok/10 px-3 py-2 text-xs text-ok flex items-center justify-between gap-2">
          <span>✓ {notice}</span>
          <button type="button" onClick={() => setNotice('')} className="text-ink-dim hover:text-ink cursor-pointer">
            [x]
          </button>
        </div>
      )}

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <TuiPanel title="users" rightLabel={`[+${summary.newUsersLast7Days} / 7d]`}>
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold text-accent">{summary.totalUsers}</span>
              <span className="text-[0.72rem] text-ok">
                актив. 7д: {summary.activeUsersLast7Days}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[0.72rem] pt-1 border-t border-line">
              <div className="text-ink-dim">
                новых 30д: <span className="text-ink">+{summary.newUsersLast30Days}</span>
              </div>
              <div className="text-ink-dim">
                telegram: <span className="text-teal">{summary.telegramLinkedUsers}</span>
              </div>
              <div className="text-ink-dim">
                дружб: <span className="text-ink">{summary.acceptedFriendships}</span>
              </div>
              <div className="text-ink-dim">
                заявок: <span className="text-warn">{summary.pendingFriendships}</span>
              </div>
            </div>
          </div>
        </TuiPanel>

        <TuiPanel title="items" rightLabel={`[+${summary.newItemsLast24h} / 24h]`}>
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold text-teal">{summary.totalItems}</span>
              <span className="text-[0.72rem] text-ink-dim">
                ~{avgItemsPerUser} / польз.
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[0.72rem] pt-1 border-t border-line">
              <div className="text-ink-dim">
                public: <span className="text-ok">{summary.publicItems}</span>
              </div>
              <div className="text-ink-dim">
                private: <span className="text-danger">{summary.privateItems}</span>
              </div>
              <div className="text-ink-dim">
                за 7д / 30д: <span className="text-ink">+{summary.newItemsLast7Days} / +{summary.newItemsLast30Days}</span>
              </div>
              <div className="text-ink-dim">
                полок всего: <span className="text-admin">{summary.totalCategories}</span>
              </div>
            </div>
          </div>
        </TuiPanel>

        <TuiPanel title="postgresql :: db" rightLabel={`[${database.databaseName}]`}>
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold text-admin">
                {formatBytes(database.totalSizeBytes)}
              </span>
              <span className="text-[0.72rem] text-ok">
                hit: {database.cacheHitRatio.toFixed(1)}%
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[0.72rem] pt-1 border-t border-line">
              <div className="text-ink-dim">
                conns:{' '}
                <span className="text-ink">
                  {database.activeConnections}/{database.maxConnections}
                </span>
              </div>
              <div className="text-ink-dim">
                таблиц: <span className="text-ink">{database.tables.length}</span>
              </div>
              <div className="text-ink-dim col-span-2 truncate">
                с фото / url:{' '}
                <span className="text-ink">
                  {summary.itemsWithImages} / {summary.itemsWithSourceUrl}
                </span>
              </div>
            </div>
          </div>
        </TuiPanel>

        <TuiPanel title="uploads :: disk" rightLabel={`[${storage.fileCount} files]`}>
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold text-warn">
                {formatBytes(storage.totalBytes)}
              </span>
              <span
                className={`text-[0.72rem] ${
                  storage.orphanedFileCount > 0 ? 'text-danger' : 'text-ok'
                }`}
              >
                лишних: {storage.orphanedFileCount}
              </span>
            </div>
            <div className="space-y-1 pt-1 border-t border-line">
              <div className="flex items-center justify-between text-[0.7rem] text-ink-dim">
                <span>диск: {formatBytes(storage.diskUsedBytes)} / {formatBytes(storage.diskTotalBytes)}</span>
                <span className="text-ink">{diskPct.toFixed(1)}%</span>
              </div>
              <div className="h-1.5 w-full bg-canvas border border-line rounded-chip overflow-hidden">
                <div
                  className="h-full transition-all"
                  style={{
                    width: `${diskPct}%`,
                    backgroundColor:
                      diskPct > 85
                        ? 'var(--accent-rose)'
                        : diskPct > 65
                        ? 'var(--accent-amber)'
                        : 'var(--accent-teal)',
                  }}
                />
              </div>
            </div>
          </div>
        </TuiPanel>
      </div>

      {/* Main Analytics Row: Database Tables + Storage & Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Left 7 cols: DB tables + Activity chart */}
        <div className="xl:col-span-7 space-y-4">
          <TuiPanel
            title="postgresql :: tables & indexes"
            rightLabel={`[total ${formatBytes(database.totalSizeBytes)}]`}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-line text-[0.7rem] uppercase text-ink-muted">
                    <th className="py-1.5 pr-3">таблица</th>
                    <th className="py-1.5 px-2 text-right">строк</th>
                    <th className="py-1.5 px-2 text-right">данные</th>
                    <th className="py-1.5 px-2 text-right">индексы</th>
                    <th className="py-1.5 px-2 text-right">toast</th>
                    <th className="py-1.5 pl-2 text-right">всего</th>
                  </tr>
                </thead>
                <tbody>
                  {database.tables.map((t) => {
                    const pct = Math.max(2, Math.round((t.totalBytes / maxTableBytes) * 100));
                    return (
                      <tr key={t.tableName} className="border-b border-line/50 hover:bg-elevated">
                        <td className="py-1.5 pr-3">
                          <div className="text-ink font-medium">{t.tableName}</div>
                          <div className="h-1 w-28 bg-canvas rounded-chip overflow-hidden mt-1">
                            <div className="h-full bg-admin" style={{ width: `${pct}%` }} />
                          </div>
                        </td>
                        <td className="py-1.5 px-2 text-right text-accent">{t.rowCount}</td>
                        <td className="py-1.5 px-2 text-right text-ink-soft">{formatBytes(t.tableBytes)}</td>
                        <td className="py-1.5 px-2 text-right text-ink-dim">{formatBytes(t.indexBytes)}</td>
                        <td className="py-1.5 px-2 text-right text-ink-muted">{formatBytes(t.toastBytes)}</td>
                        <td className="py-1.5 pl-2 text-right font-semibold text-ink">
                          {formatBytes(t.totalBytes)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </TuiPanel>

          <TuiPanel title="activity :: last 14 days" rightLabel="[items / day]">
            <div className="space-y-3">
              <div className="grid grid-cols-14 gap-1 items-end h-28 pt-4 px-1 bg-canvas border border-line rounded-card">
                {dailyActivity.map((day) => {
                  const hPct = day.itemsCreated > 0 ? Math.max(8, Math.round((day.itemsCreated / maxDailyItems) * 100)) : 2;
                  return (
                    <div
                      key={day.date}
                      title={`${day.date}: +${day.itemsCreated} объектов, +${day.usersRegistered} польз.`}
                      className="flex flex-col items-center justify-end h-full group"
                    >
                      <span className="text-[0.62rem] text-ink-dim group-hover:text-accent mb-0.5">
                        {day.itemsCreated > 0 ? day.itemsCreated : ''}
                      </span>
                      <div
                        className="w-full rounded-t-[3px] transition-colors"
                        style={{
                          height: `${hPct}%`,
                          backgroundColor: day.itemsCreated > 0 ? 'var(--accent-primary)' : 'var(--border-dim)',
                        }}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="grid grid-cols-14 gap-1 text-center text-[0.6rem] text-ink-muted">
                {dailyActivity.map((day, idx) => (
                  <div key={day.date} className="truncate">
                    {idx % 2 === 0 || idx === dailyActivity.length - 1 ? formatShortDay(day.date) : ''}
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[0.72rem] text-ink-dim">
                <span>
                  за 14 дней создано объектов:{' '}
                  <b className="text-accent">
                    {dailyActivity.reduce((acc, d) => acc + d.itemsCreated, 0)}
                  </b>
                </span>
                <span>
                  новых регистраций:{' '}
                  <b className="text-ok">
                    +{dailyActivity.reduce((acc, d) => acc + d.usersRegistered, 0)}
                  </b>
                </span>
              </div>
            </div>
          </TuiPanel>
        </div>

        {/* Right 5 cols: Statuses, Top Categories, Media Storage */}
        <div className="xl:col-span-5 space-y-4">
          <TuiPanel title="items :: status & top shelves" rightLabel={`[${summary.totalItems}]`}>
            <div className="space-y-4">
              {/* Status distribution */}
              <div className="space-y-2">
                <div className="text-[0.68rem] uppercase text-ink-muted">по статусам</div>
                <div className="h-2.5 w-full bg-canvas border border-line rounded-chip flex overflow-hidden">
                  {(['SAVED', 'ARCHIVED'] as ItemStatus[]).map((st) => {
                    const count = itemsByStatus[st] || 0;
                    const pct = summary.totalItems > 0 ? (count / summary.totalItems) * 100 : 0;
                    if (pct <= 0) return null;
                    return (
                      <div
                        key={st}
                        title={`${STATUS_META[st].label}: ${count} (${pct.toFixed(1)}%)`}
                        style={{ width: `${pct}%`, backgroundColor: STATUS_META[st].color }}
                        className="h-full"
                      />
                    );
                  })}
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[0.72rem]">
                  {(['SAVED', 'ARCHIVED'] as ItemStatus[]).map((st) => {
                    const count = itemsByStatus[st] || 0;
                    return (
                      <div
                        key={st}
                        className="border border-line rounded-ctrl bg-canvas px-2 py-1 flex items-center justify-between"
                      >
                        <span style={{ color: STATUS_META[st].color }}>{STATUS_META[st].label}</span>
                        <span className="text-ink font-semibold">{count}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Top Categories */}
              <div className="space-y-1.5 pt-2 border-t border-line">
                <div className="text-[0.68rem] uppercase text-ink-muted">топ полок (все пользователи)</div>
                {topCategories.length === 0 ? (
                  <div className="text-xs text-ink-muted">Нет категорий</div>
                ) : (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {topCategories.map((cat) => {
                      const pct = Math.max(3, Math.round((cat.itemCount / maxCatItems) * 100));
                      return (
                        <div key={cat.slug} className="space-y-0.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate flex items-center gap-1.5">
                              <span style={{ color: cat.accentColor }}>{cat.icon}</span>
                              <span className="text-ink">{cat.name}</span>
                              <span className="text-[0.68rem] text-ink-muted">/{cat.slug}</span>
                            </span>
                            <span className="text-[0.72rem] text-ink-dim shrink-0">
                              <b className="text-ink">{cat.itemCount}</b> · {cat.userCount}u
                            </span>
                          </div>
                          <div className="h-1 bg-canvas rounded-chip overflow-hidden">
                            <div
                              className="h-full"
                              style={{ width: `${pct}%`, backgroundColor: cat.accentColor || 'var(--accent-primary)' }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </TuiPanel>

          <TuiPanel title="storage :: uploads breakdown" rightLabel={`[${formatBytes(storage.totalBytes)}]`}>
            <div className="space-y-3 text-xs">
              <div className="text-[0.72rem] text-ink-muted truncate">
                dir: <span className="text-ink-soft">{storage.uploadDir}</span> · свободно на диске:{' '}
                <span className="text-ok">{formatBytes(storage.diskUsableBytes)}</span>
              </div>

              {storage.byExtension.length > 0 && (
                <div className="grid grid-cols-2 gap-1.5">
                  {storage.byExtension.map((ext) => (
                    <div
                      key={ext.extension}
                      className="border border-line rounded-ctrl bg-canvas px-2 py-1 flex items-center justify-between text-[0.72rem]"
                    >
                      <span className="text-accent">{ext.extension}</span>
                      <span className="text-ink-dim">
                        {ext.fileCount} · <b className="text-ink">{formatBytes(ext.totalBytes)}</b>
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="border border-line rounded-card bg-canvas p-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5 text-[0.72rem]">
                  <div className="text-ink-dim">
                    Неиспользуемые файлы (orphans):{' '}
                    <b className={storage.orphanedFileCount > 0 ? 'text-warn' : 'text-ok'}>
                      {storage.orphanedFileCount} ({formatBytes(storage.orphanedBytes)})
                    </b>
                  </div>
                  {storage.orphanedFileCount > storage.cleanableOrphanCount && (
                    <div className="text-[0.68rem] text-ink-muted">
                      Доступно к очистке (&gt;1ч): {storage.cleanableOrphanCount} (
                      {formatBytes(storage.cleanableOrphanBytes)})
                    </div>
                  )}
                  <div className="text-[0.68rem] text-ink-muted">
                    Автоочистка:{' '}
                    {storage.orphanCleanupEnabled ? (
                      <span className="text-teal">
                        вкл ({storage.orphanCleanupCron}, {storage.orphanCleanupZone})
                      </span>
                    ) : (
                      <span>выкл</span>
                    )}
                    {storage.lastAutoCleanupAt && (
                      <span>
                        {' '}
                        · посл.: {formatDateTime(storage.lastAutoCleanupAt)} (−{storage.lastAutoCleanupFiles},{' '}
                        {formatBytes(storage.lastAutoCleanupBytes)})
                      </span>
                    )}
                  </div>
                </div>
                {storage.cleanableOrphanCount > 0 && (
                  <button
                    type="button"
                    disabled={cleaning}
                    onClick={() => void handleCleanupOrphans()}
                    className="tui-btn tui-btn-danger py-1 text-[0.72rem]"
                  >
                    {cleaning ? '[очистка...]' : `[очистить ${formatBytes(storage.cleanableOrphanBytes)}]`}
                  </button>
                )}
              </div>
            </div>
          </TuiPanel>
        </div>
      </div>

      {/* Users Directory Table */}
      <TuiPanel
        title="users :: directory"
        rightLabel={`[${filteredUsers.length} / ${data.users.length}]`}
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted text-xs select-none">
                /
              </span>
              <input
                type="text"
                value={userFilter}
                onChange={(e) => setUserFilter(e.target.value)}
                placeholder="фильтр по логину, имени или telegram..."
                className="tui-input pl-6 text-xs"
              />
            </div>
            <div className="flex items-center gap-1 flex-wrap text-[0.72rem]">
              <span className="text-ink-muted mr-1">сорт:</span>
              {(
                [
                  ['items', 'объекты'],
                  ['media', 'медиа'],
                  ['activity', 'активность'],
                  ['created', 'регистрация'],
                  ['id', 'id'],
                ] as [UserSortKey, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSort(key)}
                  className={`px-2 py-0.5 border rounded-chip cursor-pointer ${
                    sortBy === key
                      ? 'border-accent bg-accent/12 text-accent'
                      : 'border-line text-ink-dim hover:text-ink'
                  }`}
                >
                  {label}
                  {sortBy === key ? (sortDesc ? ' ↓' : ' ↑') : ''}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-line text-[0.7rem] uppercase text-ink-muted">
                  <th className="py-1.5 pr-2">ID</th>
                  <th className="py-1.5 px-2">пользователь</th>
                  <th className="py-1.5 px-2 text-right">объекты</th>
                  <th className="py-1.5 px-2 text-right">pub / lock</th>
                  <th className="py-1.5 px-2 text-right">полки</th>
                  <th className="py-1.5 px-2 text-right">друзья</th>
                  <th className="py-1.5 px-2">telegram</th>
                  <th className="py-1.5 px-2 text-right">медиа</th>
                  <th className="py-1.5 px-2 text-right">активность</th>
                  <th className="py-1.5 pl-2 text-right">создан</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => (
                  <tr key={u.id} className="border-b border-line/50 hover:bg-elevated">
                    <td className="py-2 pr-2 text-ink-muted">#{u.id}</td>
                    <td className="py-2 px-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <UserAvatar
                          username={u.username}
                          displayName={u.displayName}
                          avatarUrl={u.avatarUrl}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-teal font-semibold">@{u.username}</span>
                            {u.isAdmin && (
                              <span className="px-1 py-0 text-[0.62rem] border border-admin/60 rounded-chip bg-admin/15 text-admin">
                                ADMIN
                              </span>
                            )}
                          </div>
                          {u.displayName && u.displayName !== u.username && (
                            <div className="text-[0.7rem] text-ink-dim truncate">{u.displayName}</div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-2 px-2 text-right font-semibold text-ink">{u.totalItems}</td>
                    <td className="py-2 px-2 text-right text-[0.72rem]">
                      <span className="text-ok">{u.publicItems}</span>
                      <span className="text-ink-muted"> / </span>
                      <span className="text-danger">{u.privateItems}</span>
                    </td>
                    <td className="py-2 px-2 text-right text-admin">{u.categoryCount}</td>
                    <td className="py-2 px-2 text-right text-accent">{u.friendCount}</td>
                    <td className="py-2 px-2 text-[0.72rem]">
                      {u.telegramLinked ? (
                        <span className="text-ok">
                          {u.telegramUsername ? `@${u.telegramUsername}` : '✓ привязан'}
                        </span>
                      ) : (
                        <span className="text-ink-muted">—</span>
                      )}
                    </td>
                    <td className="py-2 px-2 text-right text-warn">{formatBytes(u.mediaBytes)}</td>
                    <td
                      className="py-2 px-2 text-right text-[0.72rem] text-ink-dim"
                      title={formatDateTime(u.lastItemAt)}
                    >
                      {formatRelative(u.lastItemAt)}
                    </td>
                    <td className="py-2 pl-2 text-right text-[0.72rem] text-ink-muted">
                      {formatDateShort(u.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </TuiPanel>

      {/* Runtime & Integrations Footer Panel */}
      <TuiPanel title="runtime :: jvm & services" rightLabel={`[Java ${system.javaVersion}]`}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[0.72rem]">
              <span className="text-ink-dim">JVM Heap</span>
              <span className="text-ink">
                {formatBytes(system.jvmHeapUsedBytes)} / {formatBytes(system.jvmHeapMaxBytes)} ({heapPct.toFixed(0)}%)
              </span>
            </div>
            <div className="h-1.5 bg-canvas border border-line rounded-chip overflow-hidden">
              <div
                className="h-full"
                style={{
                  width: `${heapPct}%`,
                  backgroundColor: heapPct > 85 ? 'var(--accent-rose)' : 'var(--accent-primary)',
                }}
              />
            </div>
            <div className="text-[0.72rem] text-ink-muted">
              CPU cores: <span className="text-ink-soft">{system.availableProcessors}</span> · uptime:{' '}
              <span className="text-ink-soft">{formatUptime(system.jvmUptimeSeconds)}</span>
            </div>
          </div>

          <div className="space-y-1 text-[0.72rem]">
            <div className="text-ink-dim">
              Local AI: <span className="text-ink">{system.aiModel}</span>
            </div>
            <div className="text-ink-dim">
              Cloud cascade:{' '}
              {system.aiCloudEnabled ? (
                <span className="text-ok">{system.aiCloudModels.join(' → ')}</span>
              ) : (
                <span className="text-ink-muted">выключен</span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 content-start text-[0.72rem]">
            <span
              className={`px-2 py-0.5 border rounded-chip ${
                system.telegramBotEnabled
                  ? 'border-ok/50 text-ok bg-ok/10'
                  : 'border-line text-ink-muted'
              }`}
            >
              TG Bot: {system.telegramBotEnabled ? 'ON' : 'OFF'}
            </span>
            <span
              className={`px-2 py-0.5 border rounded-chip ${
                system.ruProxyEnabled
                  ? 'border-accent/50 text-accent bg-accent/10'
                  : 'border-line text-ink-muted'
              }`}
            >
              RU Proxy: {system.ruProxyEnabled ? 'ON' : 'OFF'}
            </span>
            <span
              className={`px-2 py-0.5 border rounded-chip ${
                system.youtubeCookiesConfigured
                  ? 'border-ok/50 text-ok bg-ok/10'
                  : 'border-warn/50 text-warn'
              }`}
            >
              YT Cookies: {system.youtubeCookiesConfigured ? 'OK' : 'NONE'}
            </span>
          </div>
        </div>
      </TuiPanel>
    </div>
  );
}
