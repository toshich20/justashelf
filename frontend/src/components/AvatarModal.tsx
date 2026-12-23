import { useEffect, useRef, useState } from 'react';
import { Trash2, Upload } from 'lucide-react';
import { api } from '../api';
import type { UserProfile } from '../types';
import { TuiPanel } from './TuiPanel';
import { UserAvatar } from './UserAvatar';

interface AvatarModalProps {
  user: UserProfile;
  onUpdated: (user: UserProfile) => void;
  onClose: () => void;
}

export function AvatarModal({ user, onUpdated, onClose }: AvatarModalProps) {
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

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

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <TuiPanel
          title={`profile :: @${user.username}`}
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
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <UserAvatar
                username={user.username}
                displayName={user.displayName}
                avatarUrl={user.avatarUrl}
                size="lg"
                className="border-[#7dcfff]/50"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-sm font-bold text-[#c0caf5] truncate">
                  {user.displayName || user.username}
                </div>
                <div className="text-xs text-[#73daca] truncate">@{user.username}</div>
                <div className="text-[0.72rem] text-[#565f89]">
                  Аватарка отображается в квадратной рамочке рядом с вашим именем в шапке и у друзей.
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
              className={`border border-dashed p-4 text-center cursor-pointer transition-colors ${
                dragOver
                  ? 'border-[#7dcfff] bg-[#7dcfff]/10'
                  : 'border-[#262b3d] bg-[#0c0e14] hover:border-[#7dcfff]'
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
              <div className="flex flex-col items-center gap-1.5 text-xs text-[#7982a9]">
                <Upload className="w-5 h-5 text-[#7dcfff]" />
                <span>
                  {busy
                    ? 'Загрузка...'
                    : 'Нажмите, перетащите файл или вставьте через Ctrl+V'}
                </span>
                <span className="text-[0.68rem] text-[#565f89]">PNG, JPG, WEBP, GIF</span>
              </div>
            </div>

            {notice && (
              <div className="border border-[#9ece6a]/50 bg-[#9ece6a]/10 text-[#9ece6a] px-2.5 py-1.5 text-xs">
                ✓ {notice}
              </div>
            )}
            {error && (
              <div className="border border-[#f7768e]/50 bg-[#f7768e]/10 text-[#f7768e] px-2.5 py-1.5 text-xs">
                ! {error}
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-[#262b3d]">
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
