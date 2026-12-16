import { useEffect } from 'react';
import { Link, useNavigate } from '../router';
import { useAuth } from '../auth/AuthProvider';
import { useTheme } from '../theme/ThemeProvider';
import { useTranslation } from '../i18n/I18nProvider';
import LanguageSwitcher from '../i18n/LanguageSwitcher';
import { NdopBand, NdopEmblem } from './Ndop';
import { Button } from './ui';

export default function StaffLayout({ title, subtitle, backTo = '/staff', actions, children, wide = false }) {
  const { user, restaurant, logout } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { applyTheme } = useTheme();

  useEffect(() => {
    const theme = restaurant?.settings?.theme;
    if (theme) {
      applyTheme({ ...theme, restaurantName: restaurant.name }, { persist: false });
    }
  }, [restaurant, applyTheme]);

  return (
    <div className="min-h-screen bg-background">
      <NdopBand height="h-1.5" />
      <header className="sticky top-0 z-30 border-b border-line bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-6">
          {backTo ? (
            <Link
              to={backTo}
              aria-label="Retour à mon espace"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-lg font-bold text-ink transition-colors hover:border-primary"
            >
              ←
            </Link>
          ) : (
            <NdopEmblem size={40} className="text-primary" />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[10px] font-bold uppercase tracking-[0.18em] text-muted">
              {restaurant?.name || 'Ndop Table'}
            </p>
            <h1 className="truncate font-display text-lg font-bold leading-tight text-ink sm:text-xl">
              {title}
            </h1>
            {subtitle && <p className="truncate text-[11px] text-muted">{subtitle}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {actions}
            <LanguageSwitcher className="hidden sm:inline-flex" />
            <div className="hidden text-right md:block">
              <p className="text-xs font-bold text-ink">{user?.name || user?.email}</p>
              <p className="text-[10px] text-muted">{t(`roles.${user?.role}`) || user?.role}</p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                logout();
                navigate('/login');
              }}
            >
              {t('common.logout')}
            </Button>
          </div>
        </div>
      </header>
      <main className={`mx-auto w-full px-4 py-5 sm:px-6 ${wide ? 'max-w-6xl' : 'max-w-5xl'}`}>
        {children}
      </main>
    </div>
  );
}
