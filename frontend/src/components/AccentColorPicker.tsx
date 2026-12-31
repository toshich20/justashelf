import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Pipette, RotateCcw } from 'lucide-react';
import type { UiTheme } from '../types';
import {
  accentPresetsForTheme,
  applyAccentColor,
  DEFAULT_ACCENT_BY_THEME,
  effectiveAccentColor,
  normalizeAccentColor,
} from '../utils/theme';

interface AccentColorPickerProps {
  theme: UiTheme;
  accentColor?: string | null;
  saving?: boolean;
  embedded?: boolean;
  onChange: (accentColor: string | null) => void;
}

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 155;
}

export function AccentColorPicker({
  theme,
  accentColor,
  saving = false,
  embedded = false,
  onChange,
}: AccentColorPickerProps) {
  const [open, setOpen] = useState(false);
  const normalizedSaved = normalizeAccentColor(accentColor);
  const currentColor = effectiveAccentColor(theme, accentColor);
  const defaultColor = DEFAULT_ACCENT_BY_THEME[theme];
  const presets = accentPresetsForTheme(theme);
  const [draftColor, setDraftColor] = useState(currentColor);
  const debounceRef = useRef<number | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    setDraftColor(currentColor);
  }, [currentColor]);

  useEffect(() => {
    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
      }
    };
  }, []);

  function cancelPending() {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
  }

  function handleSelectPreset(hex: string) {
    cancelPending();
    const target = hex.toLowerCase();
    setDraftColor(target);
    onChange(target === defaultColor ? null : target);
  }

  function handleCustomInput(hex: string) {
    const target = hex.toLowerCase();
    setDraftColor(target);
    applyAccentColor(target, false);
    cancelPending();
    debounceRef.current = window.setTimeout(() => {
      debounceRef.current = null;
      onChangeRef.current(target === defaultColor ? null : target);
    }, 280);
  }

  function handleReset() {
    cancelPending();
    setDraftColor(defaultColor);
    onChange(null);
  }

  const hasCustom = normalizedSaved !== null && normalizedSaved !== defaultColor;

  return (
    <div
      className={
        embedded
          ? 'pt-1.5 border-t border-line/70 space-y-2'
          : 'border border-line rounded-ctrl bg-canvas px-2.5 py-2 space-y-2'
      }
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 text-left cursor-pointer group"
      >
        <span className="inline-flex items-center gap-2 min-w-0 text-[0.7rem] text-ink-dim group-hover:text-ink transition-colors">
          <span
            className="w-3.5 h-3.5 rounded-chip border border-line-strong shrink-0"
            style={{ backgroundColor: draftColor }}
            aria-hidden="true"
          />
          <span className="truncate">Акцентный цвет</span>
        </span>
        <span className="inline-flex items-center gap-1.5 shrink-0">
          <code className="text-[0.64rem] text-ink-muted">{draftColor}</code>
          <ChevronDown
            className={`w-3.5 h-3.5 text-ink-dim transition-transform ${
              open ? 'rotate-180 text-accent' : ''
            }`}
          />
        </span>
      </button>

      {open && (
        <div className="space-y-2 pt-0.5">
          <div className="grid grid-cols-5 gap-1.5">
            {presets.map((preset) => {
              const selected = draftColor.toLowerCase() === preset.hex.toLowerCase();
              const checkDark = isLightHex(preset.hex);
              return (
                <button
                  key={preset.hex}
                  type="button"
                  disabled={saving}
                  title={`${preset.name} (${preset.hex})`}
                  aria-label={`${preset.name} ${preset.hex}`}
                  aria-pressed={selected}
                  onClick={() => handleSelectPreset(preset.hex)}
                  style={{ backgroundColor: preset.hex }}
                  className={`h-6 rounded-chip border cursor-pointer flex items-center justify-center transition-transform active:scale-95 ${
                    selected
                      ? 'border-ink ring-1 ring-ink/45'
                      : 'border-black/20 hover:border-ink/60'
                  }`}
                >
                  {selected && (
                    <Check
                      className={`w-3.5 h-3.5 ${checkDark ? 'text-[#111214]' : 'text-white'}`}
                      strokeWidth={2.75}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1 border-t border-line/60">
            <label className="inline-flex items-center gap-1.5 px-2 py-1 border border-line rounded-chip bg-elevated hover:border-line-strong text-[0.68rem] text-ink-dim hover:text-ink cursor-pointer transition-colors">
              <Pipette className="w-3 h-3 text-accent shrink-0" />
              <span>Свой цвет</span>
              <input
                type="color"
                value={draftColor}
                disabled={saving}
                onChange={(e) => handleCustomInput(e.target.value)}
                aria-label="Выбрать произвольный акцентный цвет"
                className="w-4 h-4 p-0 border-0 bg-transparent cursor-pointer shrink-0"
              />
            </label>

            {hasCustom ? (
              <button
                type="button"
                disabled={saving}
                onClick={handleReset}
                title={`Вернуть цвет по умолчанию (${defaultColor})`}
                className="inline-flex items-center gap-1 px-2 py-1 border border-line rounded-chip bg-elevated hover:border-accent hover:text-accent text-[0.68rem] text-ink-dim cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3 h-3 shrink-0" />
                <span>сброс</span>
              </button>
            ) : (
              <span className="text-[0.64rem] text-ink-muted">по умолчанию</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
