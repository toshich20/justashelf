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
              className="text-[#565f89] hover:text-[#f7768e] cursor-pointer"
            >
              [Esc ×]
            </button>
          }
          active
        >
          <div className="space-y-4 text-xs">
            {/* Live pipeline status */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="border border-[#262b3d] bg-[#0c0e14] px-3 py-2 flex items-center justify-between">
                <span className="text-[#7982a9]">YouTube cookies:</span>
                <span className={aiStatus.youtubeCookiesConfigured ? 'text-[#9ece6a] font-semibold' : 'text-[#e0af68]'}>
                  {aiStatus.youtubeCookiesConfigured ? '● LOADED' : '○ NOT SET'}
                </span>
              </div>
              <div className="border border-[#262b3d] bg-[#0c0e14] px-3 py-2 flex items-center justify-between">
                <span className="text-[#7982a9]">Local Whisper STT:</span>
                <span className={aiStatus.whisperAvailable ? 'text-[#9ece6a] font-semibold' : 'text-[#f7768e]'}>
                  {aiStatus.whisperAvailable ? '● ONLINE' : '○ OFFLINE'}
                </span>
              </div>
            </div>

            <div className="border border-[#262b3d] bg-[#0c0e14] p-3 space-y-1.5 text-[0.72rem] text-[#a9b1d6]">
              <div className="text-[#7dcfff] uppercase font-semibold">
                как получить cookies.txt (1 минута)
              </div>
              <div>
                1. Откройте в браузере <b className="text-[#c0caf5]">окно инкогнито</b> и войдите в YouTube (желательно в отдельный или обычный аккаунт, затем просто закройте вкладку — так YouTube не будет часто сбрасывать сессию).
              </div>
              <div>
                2. Экспортируйте куки с <code className="text-[#73daca]">youtube.com</code> в формате <b className="text-[#c0caf5]">Netscape cookies.txt</b> (например, расширением <i>Get cookies.txt LOCALLY</i> для Chrome/Firefox).
              </div>
              <div>
                3. Загрузите файл ниже — он хранится только на вашем сервере с правами <code className="text-[#73daca]">0600</code> и никогда не отдаётся в браузер.
              </div>
              <div className="text-[#565f89] pt-1">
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
              <label className="block text-[0.72rem] uppercase text-[#7982a9] mb-1">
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
              <div className="border border-[#9ece6a]/50 bg-[#9ece6a]/10 text-[#9ece6a] px-2.5 py-2">
                ✓ {notice}
              </div>
            )}
            {error && (
              <div className="border border-[#f7768e]/50 bg-[#f7768e]/10 text-[#f7768e] px-2.5 py-2">
                ! {error}
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-[#262b3d]">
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
