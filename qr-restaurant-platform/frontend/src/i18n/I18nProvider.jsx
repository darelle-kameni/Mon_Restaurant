import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { fr } from './translations/fr';
import { en } from './translations/en';

export const LOCALES = [
  { code: 'fr', label: 'Français', short: 'FR' },
  { code: 'en', label: 'English', short: 'EN' },
];

const MESSAGES = { fr, en };

const I18nContext = createContext(null);

function detectInitialLocale() {
  try {
    const stored = localStorage.getItem('locale');
    if (stored && MESSAGES[stored]) return stored;
    return navigator.language?.toLowerCase().startsWith('en') ? 'en' : 'fr';
  } catch {
    return 'fr';
  }
}

export function I18nProvider({ children }) {
  const [locale, setLocale] = useState(detectInitialLocale);

  const changeLocale = useCallback((nextLocale) => {
    if (!MESSAGES[nextLocale]) return;
    setLocale(nextLocale);
    try {
      localStorage.setItem('locale', nextLocale);
    } catch {
      /* stockage indisponible */
    }
  }, []);

  const t = useCallback(
    (key, vars) => {
      const messages = MESSAGES[locale] || fr;
      let text = key.split('.').reduce((acc, part) => acc?.[part], messages);
      if (typeof text !== 'string') return key;
      if (vars) {
        for (const [name, value] of Object.entries(vars)) {
          text = text.split(`{${name}}`).join(String(value));
        }
      }
      return text;
    },
    [locale]
  );

  const value = useMemo(
    () => ({ locale, setLocale: changeLocale, t }),
    [locale, changeLocale, t]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useTranslation() {
  const context = useContext(I18nContext);
  if (!context) {
    throw new Error('useTranslation doit être utilisé dans un I18nProvider');
  }
  return context;
}
