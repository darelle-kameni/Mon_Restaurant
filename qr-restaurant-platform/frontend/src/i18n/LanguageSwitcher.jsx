import { LOCALES, useTranslation } from './I18nProvider';

/**
 * Sélecteur de langue FR/EN. S'intègre dans les en-têtes (pages publiques et staff).
 */
export default function LanguageSwitcher({ className = '' }) {
  const { locale, setLocale } = useTranslation();

  return (
    <div
      role="group"
      aria-label="Langue / Language"
      className={`inline-flex items-center rounded-full border border-line bg-surface p-0.5 ${className}`}
    >
      {LOCALES.map((item) => (
        <button
          key={item.code}
          type="button"
          onClick={() => setLocale(item.code)}
          aria-pressed={locale === item.code}
          className={`min-h-[32px] min-w-[40px] rounded-full px-2.5 text-[11px] font-bold transition-colors ${
            locale === item.code
              ? 'bg-primary text-on-primary'
              : 'text-muted hover:text-ink'
          }`}
        >
          {item.short}
        </button>
      ))}
    </div>
  );
}
