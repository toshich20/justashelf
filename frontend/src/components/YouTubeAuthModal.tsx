import { useRef, useState } from 'react';
import { api } from '../api';
import type { AiStatus } from '../types';
import { TuiPanel } from './TuiPanel';

interface YouTubeAuthModalProps {
  aiStatus: AiStatus;
  onUpdated: () => Promise<void>;
  onClose: () => void;
}

export function YouTubeAuthModal({ aiStatus, onUpdated, onClose }: YouTubeAuthModalProps) {
  const [cookiesText, setCookiesText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  async function handleFileSelect(file: File) {
    setError('');
    setNotice('');
    setSaving(true);
    try {
      await api.uploadYouTubeCookiesFile(file);
      await onUpdated();
      setNotice('cookies.txt успешно загружены — субтитры и Whisper-расшифровка YouTube активны!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка загрузки файла');
    } finally {
      setSaving(false);
    }
  }

  async function handleTextSave() {
    if (!cookiesText.trim()) {
      setError('Вставьте содержимое файла cookies.txt или выберите файл выше');
      return;
    }
    setError('');
    setNotice('');
    setSaving(true);
    try {
      await api.uploadYouTubeCookiesText(cookiesText);
      setCookiesText('');
      await onUpdated();
      setNotice('cookies.txt сохранены — субтитры и Whisper-расшифровка YouTube активны!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка сохранения cookies');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!confirm('Удалить сохранённые YouTube cookies с сервера?')) return;
    setError('');
    setNotice('');
    setSaving(true);
    try {
      await api.deleteYouTubeCookies();
      await onUpdated();
      setNotice('YouTube cookies удалены');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка удаления');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div className="w-full max-w-xl my-auto" onClick={(e) => e.stopPropagation()}>
        <TuiPanel
          title="youtube :: auth & transcript pipeline"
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
        >
          <div className="space-y-4 text-xs">
            {/* Live pipeline status */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="border border-line rounded-ctrl bg-canvas px-3 py-2 flex items-center justify-between">
                <span className="text-ink-dim">YouTube cookies:</span>
                <span className={aiStatus.youtubeCookiesConfigured ? 'text-ok font-semibold' : 'text-warn'}>
                  {aiStatus.youtubeCookiesConfigured ? '● LOADED' : '○ NOT SET'}
                </span>
              </div>
              <div className="border border-line rounded-ctrl bg-canvas px-3 py-2 flex items-center justify-between">
                <span className="text-ink-dim">Local Whisper STT:</span>
                <span className={aiStatus.whisperAvailable ? 'text-ok font-semibold' : 'text-danger'}>
                  {aiStatus.whisperAvailable ? '● ONLINE' : '○ OFFLINE'}
                </span>
              </div>
            </div>

            <div className="border border-line rounded-card bg-canvas p-3 space-y-1.5 text-[0.72rem] text-ink-soft">
              <div className="text-accent uppercase font-semibold">
                как получить cookies.txt (1 минута)
              </div>
              <div>
                1. Откройте в браузере <b className="text-ink">окно инкогнито</b> и войдите в YouTube (желательно в отдельный или обычный аккаунт, затем просто закройте вкладку — так YouTube не будет часто сбрасывать сессию).
              </div>
              <div>
                2. Экспортируйте куки с <code className="text-teal">youtube.com</code> в формате <b className="text-ink">Netscape cookies.txt</b> (например, расширением <i>Get cookies.txt LOCALLY</i> для Chrome/Firefox).
              </div>
              <div>
                3. Загрузите файл ниже — он хранится только на вашем сервере с правами <code className="text-teal">0600</code> и никогда не отдаётся в браузер.
              </div>
              <div className="text-ink-muted pt-1">
                Пайплайн: yt-dlp субтитры → если субтитров нет, скачивается аудио и расшифровывается локальным Whisper → передаётся в {aiStatus.model}.
              </div>
            </div>

            {/* File upload button */}
            <div>
              <input
                ref={fileRef}
                type="file"
                accept=".txt,text/plain"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFileSelect(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={saving}
                onClick={() => fileRef.current?.click()}
                className="tui-btn tui-btn-primary w-full py-2 font-semibold"
              >
                {saving ? '>> сохранение...' : '[↑ выбрать файл cookies.txt]'}
              </button>
            </div>

            {/* Or paste raw text */}
            <div>
              <label className="block text-[0.72rem] uppercase text-ink-dim mb-1">
                или вставьте содержимое cookies.txt текстом
              </label>
              <textarea
                rows={4}
                value={cookiesText}
                onChange={(e) => setCookiesText(e.target.value)}
                placeholder={"# Netscape HTTP Cookie File\n.youtube.com\tTRUE\t/\tTRUE\t..."}
                className="tui-input text-[0.72rem] resize-y"
              />
            </div>

            {notice && (
              <div className="border border-ok/50 rounded-ctrl bg-ok/10 text-ok px-2.5 py-2">
                ✓ {notice}
              </div>
            )}
            {error && (
              <div className="border border-danger/50 rounded-ctrl bg-danger/10 text-danger px-2.5 py-2">
                ! {error}
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-line">
              {aiStatus.youtubeCookiesConfigured ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleDelete}
                  className="tui-btn tui-btn-danger"
                >
                  [удалить cookies]
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button type="button" onClick={onClose} className="tui-btn">
                  [закрыть]
                </button>
                {cookiesText.trim() && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleTextSave}
                    className="tui-btn tui-btn-primary"
                  >
                    [сохранить текст]
                  </button>
                )}
              </div>
            </div>
          </div>
        </TuiPanel>
      </div>
    </div>
  );
}
