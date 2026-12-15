import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { darken, mix, pickReadableText, TEXT_COLOR } from './color';

const NDOP_BASE = {
  id: 'ndop',
  name: 'Ndop classique',
  primary: '#1F2D5F',
  secondary: '#E9E1CF',
  background: '#F6F2E9',
};

export const PRESETS = [
  NDOP_BASE,
  {
    id: 'ndop-nuit',
    name: 'Ndop nuit',
    primary: '#141B34',
    secondary: '#D9D2BF',
    background: '#F4EFE4',
  },
  {
    id: 'ndop-clair',
    name: 'Ndop clair',
    primary: '#2B4C8C',
    secondary: '#E6E9F2',
    background: '#F5F7FB',
  },
];

export const DEFAULT_THEME = {
  ...NDOP_BASE,
  restaurantName: 'Ndop Table',
  logo: '🥘',
  merchantNumber: '',
  ndop: true,
};

const STORAGE_KEY = 'qr_restaurant_theme_v2';

/**
 * Calcule toutes les variables CSS dérivées à partir des 3 couleurs de base.
 * Utilisé à la fois pour le thème global et pour les aperçus isolés.
 */
export function computeThemeVars(theme) {
  const primary = theme.primary || DEFAULT_THEME.primary;
  const secondary = theme.secondary || DEFAULT_THEME.secondary;
  const background = theme.background || DEFAULT_THEME.background;
  return {
    '--color-primary': primary,
    '--color-secondary': secondary,
    '--color-background': background,
    '--color-text': TEXT_COLOR,
    '--color-on-primary': pickReadableText(primary),
    '--color-on-secondary': pickReadableText(secondary),
    '--color-primary-hover': darken(primary, 0.08),
    '--color-secondary-hover': darken(secondary, 0.08),
    '--color-primary-border': darken(primary, 0.16),
    '--color-secondary-border': darken(secondary, 0.18),
    '--color-border': mix(background, TEXT_COLOR, 0.12),
    '--color-surface': '#FFFFFF',
    '--color-muted': mix(background, TEXT_COLOR, 0.55),
  };
}

function loadStoredTheme() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_THEME;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_THEME, ...parsed };
  } catch {
    return DEFAULT_THEME;
  }
}

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(loadStoredTheme);

  useEffect(() => {
    const vars = computeThemeVars(theme);
    const root = document.documentElement;
    Object.entries(vars).forEach(([key, value]) => root.style.setProperty(key, value));
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme.primary);
  }, [theme]);

  const applyTheme = useCallback((next, { persist = true } = {}) => {
    setTheme((previous) => {
      const merged = { ...previous, ...next };
      if (persist) {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
        } catch {
          /* stockage indisponible : thème appliqué en mémoire uniquement */
        }
      }
      return merged;
    });
  }, []);

  const value = useMemo(
    () => ({
      theme,
      presets: PRESETS,
      applyTheme,
      saveTheme: (next) => applyTheme(next, { persist: true }),
      resetTheme: () => {
        setTheme(DEFAULT_THEME);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_THEME));
        } catch {
          /* ignore */
        }
      },
    }),
    [theme, applyTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/**
 * Applique un thème à un sous-arbre (menu client d'un restaurant différent
 * du thème courant), sans toucher au thème global.
 */
export function ThemeScope({ theme, className = '', children }) {
  const merged = { ...DEFAULT_THEME, ...(theme || {}) };
  return (
    <div style={computeThemeVars(merged)} className={`bg-background text-ink ${className}`}>
      {children}
    </div>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme doit être utilisé dans un ThemeProvider');
  return ctx;
}
