import { useEffect, useRef } from 'react';

interface BackEntry {
  id: number;
  onBack: () => void;
}

let nextId = 1;
const stack: BackEntry[] = [];
let pendingSyntheticBacks = 0;
let pendingCleanupId: number | null = null;
let initialized = false;

function handlePopState() {
  if (pendingSyntheticBacks > 0) {
    pendingSyntheticBacks--;
    return;
  }
  const top = stack.pop();
  if (top) {
    top.onBack();
  }
}

function ensureInitialized() {
  if (initialized || typeof window === 'undefined') return;
  window.addEventListener('popstate', handlePopState);
  initialized = true;
}

function currentBackId(): number | undefined {
  const state = window.history.state;
  if (state && typeof state === 'object' && '__justashelfBackId' in state) {
    const val = (state as { __justashelfBackId?: unknown }).__justashelfBackId;
    return typeof val === 'number' ? val : undefined;
  }
  return undefined;
}

function registerBackHandler(onBack: () => void): () => void {
  ensureInitialized();
  const id = nextId++;
  stack.push({ id, onBack });

  const prevState =
    window.history.state && typeof window.history.state === 'object'
      ? window.history.state
      : {};

  // Reuse an entry pending cleanup (e.g. React StrictMode double-mount or immediate reopen)
  if (pendingCleanupId !== null && currentBackId() === pendingCleanupId) {
    pendingCleanupId = null;
    window.history.replaceState({ ...prevState, __justashelfBackId: id }, '');
  } else {
    window.history.pushState({ ...prevState, __justashelfBackId: id }, '');
  }

  return () => {
    const idx = stack.findIndex((entry) => entry.id === id);
    if (idx === -1) {
      // Already popped by browser / Android back button
      return;
    }
    stack.splice(idx, 1);

    if (currentBackId() === id) {
      pendingCleanupId = id;
      setTimeout(() => {
        if (pendingCleanupId === id && currentBackId() === id) {
          pendingCleanupId = null;
          pendingSyntheticBacks++;
          window.history.back();
        }
      }, 0);
    }
  };
}

/**
 * Intercepts browser/Android Back navigation while `active` is true,
 * calling `onBack` instead of leaving the web app.
 * Automatically cleans up the synthetic history entry if closed via UI.
 */
export function useBackButtonClose(active: boolean, onBack: () => void) {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    if (!active || typeof window === 'undefined') return;
    return registerBackHandler(() => onBackRef.current());
  }, [active]);
}
