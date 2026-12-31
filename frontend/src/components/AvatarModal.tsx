import { useEffect, useRef, useState } from 'react';
import { Check, Trash2, Upload } from 'lucide-react';
import { api } from '../api';
import type { UiTheme, UserProfile } from '../types';
import {
  applyAccentColor,
  applyTheme,
  effectiveAccentColor,
  normalizeAccentColor,
  normalizeTheme,
  themeDisplayName,
} from '../utils/theme';
import { AccentColorPicker } from './AccentColorPicker';
import { TuiPanel } from './TuiPanel';
import { UserAvatar } from './UserAvatar';

interface AvatarModalProps {
  user: UserProfile;
  onUpdated: (user: UserProfile) => void;
  onClose: () => void;
}

const THEME_OPTIONS: {
  id: UiTheme;
  label: string;
  subtitle: string;
}[] = [
  {
    id: 'tui',
    label: 'TUI',
    subtitle: 'По умолчанию · терминал',
  },
  {
    id: 'polinni_dark',
    label: 'Polinni Dark',
    subtitle: 'Тёмная · скругления',
  },
  {
    id: 'polinni_light',
    label: 'Polinni Light',
    subtitle: 'Светлая · скругления',
  },
];

export function AvatarModal({ user, onUpdated, onClose }: AvatarModalProps) {
  const [busy, setBusy] = useState(false);
  const [themeBusy, setThemeBusy] = useState(false);
  const [accentBusy, setAccentBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const currentTheme = normalizeTheme(user.theme);
  const tuiPreviewAccent = effectiveAccentColor('tui', user.accentColor);
  const polinniDarkAccent = effectiveAccentColor('polinni_dark', user.accentColor);
  const polinniLightAccent = effectiveAccentColor('polinni_light', user.accentColor);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    function onPaste(e: ClipboardEvent) {
      let imageFile: File | null = null;
      const items = e.clipboardData?.items;
      if (items) {
        for (const item of items) {
          if (item.type.startsWith('image/')) {
            imageFile = item.getAsFile();
            if (imageFile) break;
          }
        }
      }
      if (!imageFile && e.clipboardData?.files?.length) {
        const firstImg = Array.from(e.clipboardData.files).find((f) => f.type.startsWith('image/'));
        if (firstImg) imageFile = firstImg;
      }
      if (imageFile) {
        e.preventDefault();
        void handleUpload(imageFile);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
    };
  }, [onClose]);

  async function handleUpload(file: File) {
    if (!file.type.startsWith('image/')) {
      setError('Выберите изображение (PNG, JPG, WEBP, GIF)');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updated = await api.uploadAvatar(file);
      onUpdated(updated);
      setNotice('Аватарка обновлена');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить аватарку');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updated = await api.deleteAvatar();
      onUpdated(updated);
      setNotice('Аватарка удалена');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось удалить аватарку');
    } finally {
      setBusy(false);
    }
  }

  async function handleSelectTheme(nextTheme: UiTheme) {
    if (nextTheme === currentTheme || themeBusy) return;
    setThemeBusy(true);
    setError('');
    setNotice('');
    applyTheme(nextTheme);
    try {
      const updated = await api.updateTheme(nextTheme);
      onUpdated(updated);
      setNotice(`Включена тема ${themeDisplayName(nextTheme)}`);
    } catch (err) {
      applyTheme(currentTheme);
      setError(err instanceof Error ? err.message : 'Не удалось сохранить тему оформления');
    } finally {
      setThemeBusy(false);
    }
  }

  async function handleSelectAccentColor(nextAccent: string | null) {
    const normalizedNext = normalizeAccentColor(nextAccent);
    const prevAccent = normalizeAccentColor(user.accentColor);
    if (normalizedNext === prevAccent || accentBusy) return;
    setAccentBusy(true);
    setError('');
    setNotice('');
    applyAccentColor(normalizedNext);
    try {
      const updated = await api.updateAccentColor(normalizedNext);
      onUpdated(updated);
      setNotice(
        normalizedNext
          ? `Акцентный цвет обновлён (${normalizedNext})`
          : 'Возвращён акцентный цвет по умолчанию'
      );
    } catch (err) {
      applyAccentColor(prevAccent);
      setError(err instanceof Error ? err.message : 'Не удалось сохранить акцентный цвет');
    } finally {
      setAccentBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div className="w-full max-w-lg my-auto" onClick={(e) => e.stopPropagation()}>
        <TuiPanel
          title={`profile :: @${user.username}`}
          rightLabel={
            <button
              type="button"
              onClick={onClose}
              className="text-ink-muted hover:text-danger cursor-pointer"
            >
              [Esc ×]
            </button>
          }
          active
          bodyClassName="max-h-[84dvh] overflow-y-auto"
        >
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <UserAvatar
                username={user.username}
                displayName={user.displayName}
                avatarUrl={user.avatarUrl}
                size="lg"
                className="border-accent/50"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-sm font-bold text-ink truncate">
                  {user.displayName || user.username}
                </div>
                <div className="text-xs text-teal truncate">@{user.username}</div>
                <div className="text-[0.72rem] text-ink-muted">
                  Аватарка отображается рядом с вашим именем в шапке и у друзей.
                </div>
              </div>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const f = e.dataTransfer.files?.[0];
                if (f) void handleUpload(f);
              }}
              onClick={() => !busy && fileInputRef.current?.click()}
              className={`border border-dashed rounded-card p-3.5 text-center cursor-pointer transition-colors ${
                dragOver
                  ? 'border-accent bg-accent/10'
                  : 'border-line bg-canvas hover:border-accent'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleUpload(f);
                  e.target.value = '';
                }}
              />
              <div className="flex flex-col items-center gap-1 text-xs text-ink-dim">
                <Upload className="w-4 h-4 text-accent" />
                <span>
                  {busy
                    ? 'Загрузка...'
                    : 'Нажмите, перетащите файл или вставьте через Ctrl+V'}
                </span>
                <span className="text-[0.68rem] text-ink-muted">PNG, JPG, WEBP, GIF</span>
              </div>
            </div>

            {/* Interface Theme Selector */}
            <div className="pt-3 border-t border-line space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[0.72rem] uppercase tracking-wider text-ink-dim font-medium">
                  тема интерфейса
                </span>
                <span className="text-[0.68rem] text-ink-muted">сохраняется в профиле</span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {THEME_OPTIONS.map((opt) => {
                  const selected = currentTheme === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={themeBusy}
                      aria-pressed={selected}
                      onClick={() => void handleSelectTheme(opt.id)}
                      className={`text-left border rounded-card p-2 space-y-2 cursor-pointer transition-colors ${
                        selected
                          ? 'border-accent bg-accent/10'
                          : 'border-line bg-canvas hover:border-line-strong'
                      }`}
                    >
                      {/* Mini visual preview of theme */}
                      {opt.id === 'polinni_dark' ? (
                        <div
                          className="theme-preview-rounded p-1.5 border"
                          style={{
                            backgroundColor: '#111214',
                            borderColor: '#30343d',
                          }}
                        >
                          <div
                            className="theme-preview-rounded-sm border overflow-hidden"
                            style={{
                              backgroundColor: '#1a1b1f',
                              borderColor: '#474d5a',
                            }}
                          >
                            <div
                              className="px-1.5 py-0.5 flex items-center justify-between border-b"
                              style={{
                                backgroundColor: '#1f2126',
                                borderColor: '#30343d',
                              }}
                            >
                              <span
                                className="inline-block w-6 h-1.5 theme-preview-rounded-sm"
                                style={{ backgroundColor: '#eceef2', opacity: 0.75 }}
                              />
                              <span
                                className="inline-block w-2.5 h-1.5 theme-preview-rounded-sm"
                                style={{ backgroundColor: polinniDarkAccent }}
                              />
                            </div>
                            <div className="p-1.5 space-y-1">
                              <div
                                className="h-2 w-full theme-preview-rounded-sm border"
                                style={{
                                  backgroundColor: '#23262c',
                                  borderColor: '#30343d',
                                }}
                              />
                              <div
                                className="h-2 w-2/3 theme-preview-rounded-sm"
                                style={{ backgroundColor: '#2c3038' }}
                              />
                            </div>
                          </div>
                        </div>
                      ) : opt.id === 'polinni_light' ? (
                        <div
                          className="theme-preview-rounded p-1.5 border"
                          style={{
                            backgroundColor: '#f3f4f6',
                            borderColor: '#dcdfe6',
                          }}
                        >
                          <div
                            className="theme-preview-rounded-sm border overflow-hidden"
                            style={{
                              backgroundColor: '#ffffff',
                              borderColor: '#c2c8d4',
                            }}
                          >
                            <div
                              className="px-1.5 py-0.5 flex items-center justify-between border-b"
                              style={{
                                backgroundColor: '#f8f9fb',
                                borderColor: '#dcdfe6',
                              }}
                            >
                              <span
                                className="inline-block w-6 h-1.5 theme-preview-rounded-sm"
                                style={{ backgroundColor: '#181a1f', opacity: 0.65 }}
                              />
                              <span
                                className="inline-block w-2.5 h-1.5 theme-preview-rounded-sm"
                                style={{ backgroundColor: polinniLightAccent }}
                              />
                            </div>
                            <div className="p-1.5 space-y-1">
                              <div
                                className="h-2 w-full theme-preview-rounded-sm border"
                                style={{
                                  backgroundColor: '#f3f4f6',
                                  borderColor: '#dcdfe6',
                                }}
                              />
                              <div
                                className="h-2 w-2/3 theme-preview-rounded-sm"
                                style={{ backgroundColor: '#e5e7eb' }}
                              />
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div
                          className="theme-preview-sharp p-1.5 border"
                          style={{
                            backgroundColor: '#0c0e14',
                            borderColor: '#262b3d',
                          }}
                        >
                          <div
                            className="relative border mt-1 pt-2 px-1.5 pb-1.5 space-y-1"
                            style={{
                              backgroundColor: '#11131b',
                              borderColor: tuiPreviewAccent,
                            }}
                          >
                            <span
                              className="absolute -top-1.5 left-1.5 px-1 text-[7px] leading-none font-mono uppercase"
                              style={{
                                backgroundColor: '#11131b',
                                color: tuiPreviewAccent,
                              }}
                            >
                              tui
                            </span>
                            <div
                              className="h-2 w-full border"
                              style={{
                                backgroundColor: '#161925',
                                borderColor: '#262b3d',
                              }}
                            />
                            <div
                              className="h-2 w-2/3"
                              style={{ backgroundColor: '#1b2030' }}
                            />
                          </div>
                        </div>
                      )}

                      <div className="space-y-0.5">
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className={`text-[0.72rem] font-semibold truncate ${
                              selected ? 'text-accent' : 'text-ink'
                            }`}
                          >
                            {opt.label}
                          </span>
                          {selected && <Check className="w-3 h-3 text-accent shrink-0" />}
                        </div>
                        <div className="text-[0.62rem] text-ink-muted leading-tight">
                          {opt.subtitle}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <AccentColorPicker
                theme={currentTheme}
                accentColor={user.accentColor}
                saving={accentBusy}
                onChange={(color) => void handleSelectAccentColor(color)}
              />
            </div>

            {notice && (
              <div className="border border-ok/50 rounded-ctrl bg-ok/10 text-ok px-2.5 py-1.5 text-xs">
                ✓ {notice}
              </div>
            )}
            {error && (
              <div className="border border-danger/50 rounded-ctrl bg-danger/10 text-danger px-2.5 py-1.5 text-xs">
                ! {error}
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-line">
              {user.avatarUrl ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDelete}
                  className="tui-btn tui-btn-danger text-xs"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>убрать аватарку</span>
                </button>
              ) : (
                <span />
              )}
              <button type="button" onClick={onClose} className="tui-btn tui-btn-primary text-xs">
                [готово]
              </button>
            </div>
          </div>
        </TuiPanel>
      </div>
    </div>
  );
}
