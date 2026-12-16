import { Link } from '../router';
import { NdopBand } from './Ndop';
import { useTranslation } from '../i18n/I18nProvider';

export default function PageTopBar({ title, subtitle, backTo, onBack, left, right, restaurantName }) {
  const { t } = useTranslation();
  const showBack = backTo || onBack;
  return (
    <div className="sticky top-0 z-30">
      <NdopBand height="h-1.5" />
      <header className="border-b border-line bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3 sm:px-6">
          {left ||
            (showBack ? (
              backTo ? (
                <Link
                  to={backTo}
                  aria-label={t('common.back')}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-lg font-bold text-ink transition-colors hover:border-primary"
                >
                  ←
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={onBack}
                  aria-label={t('common.back')}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-lg font-bold text-ink transition-colors hover:border-primary"
                >
                  ←
                </button>
              )
            ) : null)}
          <div className="min-w-0 flex-1">
            {restaurantName && (
              <p className="truncate text-[10px] font-bold uppercase tracking-[0.18em] text-muted">
                {restaurantName}
              </p>
            )}
            <h1 className="truncate font-display text-lg font-bold leading-tight text-ink sm:text-xl">
              {title}
            </h1>
            {subtitle && <p className="truncate text-[11px] text-muted">{subtitle}</p>}
          </div>
          {right}
        </div>
      </header>
    </div>
  );
}
