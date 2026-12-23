import { useEffect, useState } from 'react';
import { api } from '../api';
import type { TelegramCodeResponse, TelegramStatus } from '../types';
import { TuiPanel } from './TuiPanel';

interface TelegramLinkModalProps {
  status: TelegramStatus;
  onUpdated: () => Promise<void>;
  onClose: () => void;
}

export function TelegramLinkModal({ status, onUpdated, onClose }: TelegramLinkModalProps) {
  const [generated, setGenerated] = useState<TelegramCodeResponse | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Auto-generate code right away if user is NOT linked yet
  useEffect(() => {
    if (!status.linked && !generated) {
      void handleGenerateCode();
    }
  }, []);

  // Countdown timer for active code
  useEffect(() => {
    if (!generated) return;
    function tick() {
      const diff = Math.max(0, Math.floor((new Date(generated!.expiresAt).getTime() - Date.now()) / 1000));
      setSecondsLeft(diff);
    }
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [generated]);

  // Poll linking status every 3s while a code is active so UI updates automatically once linked
  useEffect(() => {
    if (!generated || secondsLeft <= 0) return;
    const prevTgId = status.telegramUserId;
    const prevLinkedAt = status.linkedAt;
    const id = setInterval(async () => {
      try {
        const fresh = await api.telegramStatus();
        if (fresh.linked && (fresh.telegramUserId !== prevTgId || fresh.linkedAt !== prevLinkedAt)) {
          await onUpdated();
          setGenerated(null);
          setNotice(
            `Telegram успешно привязан (${fresh.telegramUsername ? '@' + fresh.telegramUsername : 'ID ' + fresh.telegramUserId})!`
          );
        }
      } catch {
        // ignore transient poll error
      }
    }, 3000);
    return () => clearInterval(id);
  }, [generated, secondsLeft, status.telegramUserId, status.linkedAt, onUpdated]);

  async function handleGenerateCode() {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const resp = await api.generateTelegramCode();
      setGenerated(resp);
      setCopied(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сгенерировать код');
    } finally {
      setLoading(false);
    }
  }

  async function handleUnlink() {
    if (!confirm('Отвязать текущий Telegram от вашего аккаунта полки?')) return;
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await api.unlinkTelegram();
      setGenerated(null);
      await onUpdated();
      setNotice('Telegram отвязан.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось отвязать Telegram');
    } finally {
      setLoading(false);
    }
  }

  async function handleCopy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  }

  function formatTimer(sec: number): string {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  const botUsername = generated?.botUsername || status.botUsername;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div className="w-full max-w-lg my-auto" onClick={(e) => e.stopPropagation()}>
        <TuiPanel
          title="telegram :: bot link"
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
            {/* Status header */}
            <div className="border border-[#262b3d] bg-[#0c0e14] px-3 py-2 flex items-center justify-between gap-2">
              <span className="text-[#7982a9]">Статус Telegram:</span>
              <span className={status.linked ? 'text-[#9ece6a] font-semibold' : 'text-[#e0af68]'}>
                {status.linked
                  ? `● авторизован (${status.telegramUsername ? '@' + status.telegramUsername : 'ID ' + status.telegramUserId})`
                  : '○ не привязан'}
              </span>
            </div>

            {!status.botConfigured && (
              <div className="border border-[#e0af68]/60 bg-[#e0af68]/10 text-[#e0af68] px-3 py-2.5 text-[0.72rem] space-y-1">
                <div className="font-semibold">⚠ Токен бота пока не задан на сервере</div>
                <div className="text-[#c0caf5]">
                  Добавьте <code className="text-[#7dcfff]">TELEGRAM_BOT_TOKEN=...</code> в файл <code>.env</code> стека и перезапустите <code>justashelf-backend</code>. Код уже можно генерировать и проверять.
                </div>
              </div>
            )}

            {/* Warning when already linked */}
            {status.linked && (
              <div className="border border-[#f7768e]/60 bg-[#f7768e]/10 text-[#f7768e] px-3 py-2.5 space-y-1">
                <div className="font-semibold">⚠ Внимание</div>
                <div className="text-[0.72rem] text-[#c0caf5]">
                  К вашему аккаунту уже привязан Telegram (
                  <b>{status.telegramUsername ? '@' + status.telegramUsername : 'ID ' + status.telegramUserId}</b>
                  ). Привязка другого Telegram ID сделает предыдущую привязку недействительной.
                </div>
              </div>
            )}

            {/* Generated One-Time Code Display */}
            {generated && (
              <div className="border border-[#7dcfff] bg-[#0c0e14] p-4 text-center space-y-3">
                <div className="text-[0.72rem] uppercase text-[#7982a9]">
                  одноразовый код привязки (действует 15 мин)
                </div>

                <div className="text-2xl font-bold tracking-[0.35em] text-[#7dcfff] select-all py-1">
                  {generated.code}
                </div>

                <div className="text-[0.72rem] text-[#7982a9]">
                  {secondsLeft > 0 ? (
                    <>
                      Истекает через:{' '}
                      <span className={secondsLeft < 120 ? 'text-[#f7768e] font-semibold' : 'text-[#9ece6a] font-semibold'}>
                        {formatTimer(secondsLeft)}
                      </span>
                    </>
                  ) : (
                    <span className="text-[#f7768e]">Код истёк — сгенерируйте новый</span>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleCopy(generated.code)}
                    className="tui-btn tui-btn-primary"
                  >
                    {copied ? '[✓ скопировано]' : '[копировать код]'}
                  </button>
                  {botUsername && (
                    <a
                      href={`https://t.me/${botUsername}?start=${generated.code}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="tui-btn tui-btn-success"
                    >
                      [открыть @{botUsername} (код подставится сам) →]
                    </a>
                  )}
                </div>

                <div className="text-[0.72rem] text-[#565f89] pt-1">
                  Откройте бота в Telegram, нажмите Start и отправьте этот код (или нажмите кнопку выше).
                </div>
              </div>
            )}

            {notice && (
              <div className="border border-[#9ece6a]/60 bg-[#9ece6a]/10 text-[#9ece6a] px-3 py-2">
                ✓ {notice}
              </div>
            )}
            {error && (
              <div className="border border-[#f7768e]/60 bg-[#f7768e]/10 text-[#f7768e] px-3 py-2">
                ! {error}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#262b3d]">
              {status.linked ? (
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleUnlink}
                  className="tui-btn tui-btn-danger"
                >
                  [отвязать]
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGenerateCode}
                  className="tui-btn tui-btn-primary"
                >
                  {loading
                    ? '>> генерация...'
                    : status.linked
                    ? '[получить новый код]'
                    : generated
                    ? '[обновить код]'
                    : '[получить код]'}
                </button>
                <button type="button" onClick={onClose} className="tui-btn">
                  [закрыть]
                </button>
              </div>
            </div>
          </div>
        </TuiPanel>
      </div>
    </div>
  );
}
