import type { UiTheme } from '../types';

const THEME_KEY = 'justashelf_theme';

export function normalizeTheme(value?: string | null): UiTheme {
  return value === 'modern' ? 'modern' : 'tui';
}

export function applyTheme(theme: UiTheme, persist = true) {
  const normalized = normalizeTheme(theme);
  document.documentElement.dataset.theme = normalized;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', normalized === 'modern' ? '#111214' : '#0c0e14');
  }
  if (persist) {
    try {
      localStorage.setItem(THEME_KEY, normalized);
    } catch {
      // ignore storage errors
    }
  }
}

export function clearCachedTheme() {
  try {
    localStorage.removeItem(THEME_KEY);
  } catch {
    // ignore storage errors
  }
  applyTheme('tui', false);
}
