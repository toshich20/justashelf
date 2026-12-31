import type { UiTheme } from '../types';

const THEME_KEY = 'justashelf_theme';
const ACCENT_KEY = 'justashelf_accent';
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export const DEFAULT_ACCENT_BY_THEME: Record<UiTheme, string> = {
  tui: '#7dcfff',
  modern: '#7ca7db',
};

export const ACCENT_COLOR_PRESETS: { hex: string; name: string }[] = [
  { hex: '#7ca7db', name: 'Стальной' },
  { hex: '#7dcfff', name: 'Голубой' },
  { hex: '#6ec4b4', name: 'Бирюзовый' },
  { hex: '#7ec278', name: 'Зелёный' },
  { hex: '#d8a657', name: 'Янтарный' },
  { hex: '#e08a5c', name: 'Терракота' },
  { hex: '#e06c75', name: 'Коралловый' },
  { hex: '#a98eda', name: 'Фиолетовый' },
  { hex: '#d482b8', name: 'Розовый' },
  { hex: '#c8cdd6', name: 'Серебристый' },
];

export function normalizeTheme(value?: string | null): UiTheme {
  return value === 'modern' ? 'modern' : 'tui';
}

export function normalizeAccentColor(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim().toLowerCase();
  return HEX_COLOR_RE.test(trimmed) ? trimmed : null;
}

export function effectiveAccentColor(theme: UiTheme, accentColor?: string | null): string {
  return normalizeAccentColor(accentColor) ?? DEFAULT_ACCENT_BY_THEME[normalizeTheme(theme)];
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

export function applyAccentColor(accentColor?: string | null, persist = true) {
  const normalized = normalizeAccentColor(accentColor);
  if (normalized) {
    document.documentElement.style.setProperty('--accent-primary', normalized);
  } else {
    document.documentElement.style.removeProperty('--accent-primary');
  }
  if (persist) {
    try {
      if (normalized) localStorage.setItem(ACCENT_KEY, normalized);
      else localStorage.removeItem(ACCENT_KEY);
    } catch {
      // ignore storage errors
    }
  }
}

export function applyUserAppearance(
  theme?: string | null,
  accentColor?: string | null,
  persist = true
) {
  applyTheme(normalizeTheme(theme), persist);
  applyAccentColor(accentColor, persist);
}

export function clearCachedTheme() {
  try {
    localStorage.removeItem(THEME_KEY);
    localStorage.removeItem(ACCENT_KEY);
  } catch {
    // ignore storage errors
  }
  applyTheme('tui', false);
  applyAccentColor(null, false);
}
