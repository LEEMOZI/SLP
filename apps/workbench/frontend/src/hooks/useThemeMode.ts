import { useCallback, useEffect, useState } from 'react';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'slp-theme-mode';
const DARK_MEDIA = '(prefers-color-scheme: dark)';

export function getStoredThemeMode(): ThemeMode {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (value === 'light' || value === 'dark' || value === 'system') return value;
  } catch {
    // 本地存储不可用时退回系统主题
  }
  return 'system';
}

function systemPrefersDark(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.(DARK_MEDIA).matches);
}

export function resolveTheme(mode: ThemeMode): ResolvedTheme {
  if (mode === 'system') return systemPrefersDark() ? 'dark' : 'light';
  return mode;
}

export function applyTheme(mode: ThemeMode): ResolvedTheme {
  const resolved = resolveTheme(mode);
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = resolved;
    document.documentElement.dataset.themeMode = mode;
    document.documentElement.style.colorScheme = resolved;
  }
  return resolved;
}

/** 在应用启动渲染前同步应用主题，并监听系统外观变化。 */
export function initializeTheme(): void {
  applyTheme(getStoredThemeMode());
  if (typeof window === 'undefined' || !window.matchMedia) return;
  const media = window.matchMedia(DARK_MEDIA);
  const handleChange = () => {
    applyTheme(getStoredThemeMode());
  };
  if (typeof media.addEventListener === 'function') {
    media.addEventListener('change', handleChange);
  } else if (typeof media.addListener === 'function') {
    media.addListener(handleChange);
  }
}

export function useThemeMode() {
  const [mode, setModeState] = useState<ThemeMode>(getStoredThemeMode);
  const [resolved, setResolved] = useState<ResolvedTheme>(() => resolveTheme(getStoredThemeMode()));

  useEffect(() => {
    const media = window.matchMedia(DARK_MEDIA);
    const update = () => {
      setResolved(applyTheme(mode));
    };
    update();
    if (mode !== 'system') return;
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', update);
      return () => media.removeEventListener('change', update);
    }
    media.addListener(update);
    return () => media.removeListener(update);
  }, [mode]);

  const setMode = useCallback((next: ThemeMode) => {
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // 忽略本地存储写入失败
    }
    setModeState(next);
    setResolved(applyTheme(next));
  }, []);

  return { mode, resolvedTheme: resolved, setMode };
}
