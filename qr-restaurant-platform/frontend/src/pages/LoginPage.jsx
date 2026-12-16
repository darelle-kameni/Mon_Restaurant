import { useState } from 'react';
import { Link, useNavigate } from '../router';
import { api } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';
import { Button, Field, Input } from '../components/ui';
import { NdopBackdrop, NdopBand, NdopDivider, NdopEmblem } from '../components/Ndop';
import { DEFAULT_THEME, ThemeScope } from '../theme/ThemeProvider';
import { useTranslation } from '../i18n/I18nProvider';
import LanguageSwitcher from '../i18n/LanguageSwitcher';

const DEMO_ACCOUNTS = [
  { role: 'manager', email: 'gerant@ndop.local', password: 'Gerant1234!' },
  { role: 'cook', email: 'cuisine@ndop.local', password: 'Cuisine1234!' },
  { role: 'cashier', email: 'caisse@ndop.local', password: 'Caisse1234!' },
  { role: 'server', email: 'service@ndop.local', password: 'Service1234!' },
  { role: 'admin', email: 'admin@ndop.local', password: 'Admin1234!' },
];

export default function LoginPage() {
  const { login } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await api('/api/auth/login', {
        method: 'POST',
        auth: false,
        body: { email, password },
      });
      login(data.token);
      navigate(data.user.role === 'admin' ? '/admin' : '/staff', { replace: true });
    } catch (err) {
      setError(err.message || t('login.error'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ThemeScope theme={DEFAULT_THEME} className="min-h-screen">
      <div className="min-h-screen lg:grid lg:grid-cols-[0.95fr_1.05fr]">
        <aside className="relative hidden overflow-hidden bg-primary p-10 text-on-primary lg:flex lg:flex-col lg:justify-between">
          <NdopBackdrop opacity={0.2} />
          <Link to="/" className="relative flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-btn bg-surface">
              <NdopEmblem size={36} className="text-primary" />
            </span>
            <span className="font-display text-xl font-bold">Ndop Table</span>
          </Link>
          <div className="relative">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] opacity-75">
              {t('login.proEyebrow')}
            </p>
            <h1 className="mt-3 max-w-md font-display text-4xl font-bold leading-tight">
              {t('login.proTitle')}
            </h1>
            <p className="mt-4 max-w-md text-sm leading-relaxed opacity-80">
              {t('login.proText')}
            </p>
          </div>
          <p className="relative text-[11px] opacity-70">
            {t('login.proFooter')}
          </p>
        </aside>

        <main className="flex min-h-screen flex-col px-5 py-6 sm:px-10">
          <div className="lg:hidden">
            <NdopBand height="h-2" />
          </div>
          <div className="flex items-center justify-between">
            <Link
              to="/"
              className="inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-muted hover:text-primary"
            >
              <span aria-hidden="true">←</span> {t('common.back')}
            </Link>
            <LanguageSwitcher />
          </div>

          <div className="mx-auto my-auto w-full max-w-md py-8">
            <div className="flex items-center gap-3">
              <NdopEmblem size={40} className="text-primary lg:hidden" />
              <div>
                <p className="eyebrow">{t('login.eyebrow')}</p>
                <h1 className="mt-1 font-display text-2xl font-bold text-ink">{t('login.title')}</h1>
              </div>
            </div>
            <p className="mt-2 text-sm text-muted">{t('login.subtitle')}</p>

            <form onSubmit={submit} className="mt-6 space-y-4">
              <Field label={t('login.email')}>
                <Input
                  type="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="gerant@restaurant.fr"
                  autoComplete="email"
                />
              </Field>
              <Field label={t('login.password')}>
                <Input
                  type="password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                />
              </Field>
              {error && (
                <p role="alert" className="rounded-btn border border-danger/30 bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">
                  {error}
                </p>
              )}
              <Button type="submit" size="lg" className="w-full" disabled={loading}>
                {loading ? t('login.submitting') : t('login.submit')}
              </Button>
            </form>

            {import.meta.env.DEV && (
              <>
                <NdopDivider className="my-6" />
                <details className="rounded-card border border-line bg-surface p-4 text-sm">
                  <summary className="cursor-pointer font-bold text-ink">
                    {t('login.demoAccounts')}
                  </summary>
                  <p className="mt-2 text-xs text-muted">
                    {t('login.demoHint')}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {DEMO_ACCOUNTS.map((account) => (
                      <button
                        key={account.email}
                        type="button"
                        onClick={() => {
                          setEmail(account.email);
                          setPassword(account.password);
                          setError('');
                        }}
                        className="min-h-[40px] rounded-full border border-line bg-background px-3 text-xs font-bold text-ink transition-colors hover:border-primary hover:text-primary"
                      >
                        {t(`roles.${account.role}`)}
                      </button>
                    ))}
                  </div>
                </details>
              </>
            )}
          </div>
        </main>
      </div>
    </ThemeScope>
  );
}
