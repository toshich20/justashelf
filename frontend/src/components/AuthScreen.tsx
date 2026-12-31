import React, { useState } from 'react';
import { api, setToken } from '../api';
import type { UserProfile } from '../types';
import { TuiPanel } from './TuiPanel';

interface AuthScreenProps {
  onSuccess: (user: UserProfile) => void;
}

export function AuthScreen({ onSuccess }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const resp =
        mode === 'login'
          ? await api.login(username, password)
          : await api.register(username, displayName, password);
      setToken(resp.token);
      onSuccess(resp.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка авторизации');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center space-y-1">
          <pre className="text-accent text-xs leading-tight inline-block text-left select-none">
{`┌────────────────────────────────────────┐
│  JUSTASHELF // SELF-HOSTED TUI CATALOG │
└────────────────────────────────────────┘`}
          </pre>
          <p className="text-ink-muted text-xs">
            ссылки · скриншоты · фильмы · места · вишлист · рецепты
          </p>
        </div>

        <TuiPanel
          title={mode === 'login' ? 'auth :: login' : 'auth :: register'}
          rightLabel={mode === 'login' ? '[v1.0]' : '[new user]'}
          active
        >
          <div className="flex border-b border-line mb-4">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(''); }}
              className={`flex-1 py-1.5 text-xs uppercase tracking-wider border-b-2 transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'border-accent text-accent'
                  : 'border-transparent text-ink-muted hover:text-ink'
              }`}
            >
              [1] вход
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setError(''); }}
              className={`flex-1 py-1.5 text-xs uppercase tracking-wider border-b-2 transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'border-accent text-accent'
                  : 'border-transparent text-ink-muted hover:text-ink'
              }`}
            >
              [2] регистрация
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="block text-[0.72rem] uppercase text-ink-dim mb-1">
                username
              </label>
              <input
                type="text"
                required
                autoFocus
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="toshich"
                className="tui-input"
              />
            </div>

            {mode === 'register' && (
              <div>
                <label className="block text-[0.72rem] uppercase text-ink-dim mb-1">
                  display_name <span className="text-ink-muted">(опционально)</span>
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Антон"
                  className="tui-input"
                />
              </div>
            )}

            <div>
              <label className="block text-[0.72rem] uppercase text-ink-dim mb-1">
                password
              </label>
              <input
                type="password"
                required
                minLength={mode === 'register' ? 6 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="tui-input"
              />
            </div>

            {error && (
              <div className="border border-danger/60 rounded-ctrl bg-danger/10 text-danger px-2.5 py-2 text-xs">
                ! {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="tui-btn tui-btn-primary w-full py-2 mt-2 uppercase tracking-wider font-semibold"
            >
              {loading
                ? '>> authenticating...'
                : mode === 'login'
                ? '>> войти на полку'
                : '>> создать аккаунт'}
            </button>
          </form>
        </TuiPanel>

        <div className="text-center text-[0.72rem] text-ink-muted">
          local docker instance · spring boot + postgresql + ollama vision
        </div>
      </div>
    </div>
  );
}
