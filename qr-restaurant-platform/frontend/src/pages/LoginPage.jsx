import { useState } from 'react';
import { Link, useNavigate } from '../router';
import { api } from '../lib/api';
import { API_URL } from '../lib/config';
import { useAuth } from '../auth/AuthProvider';
import { Button, Field, Input } from '../components/ui';
import { NdopBackdrop, NdopBand, NdopDivider, NdopEmblem } from '../components/Ndop';
import { DEFAULT_THEME, ThemeScope } from '../theme/ThemeProvider';
import { useTranslation } from '../i18n/I18nProvider';
import LanguageSwitcher from '../i18n/LanguageSwitcher';

export default function LoginPage() {
  const { login } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState('email'); // 'email' | 'code'
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [devCode, setDevCode] = useState('');

  const requestCode = async (event) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await api('/api/auth/request-code', {
        method: 'POST',
        auth: false,
        body: { email },
      });
      if (data.devCode) setDevCode(data.devCode);
      setStep('code');
    } catch (err) {
      setError(err.message || t('login.error'));
    } finally {
      setLoading(false);
    }
  };

  const submitCode = async (event) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await api('/api/auth/verify-code', {
        method: 'POST',
        auth: false,
        body: { email, code },
      });
      login(data.token);
      navigate(data.user.role === 'admin' ? '/admin' : '/staff', { replace: true });
    } catch (err) {
      setError(err.message || t('login.invalidCode'));
    } finally {
      setLoading(false);
    }
  };

  const googleLogin = () => {
    window.location.href = `${API_URL}/api/auth/google`;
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

            {step === 'email' ? (
              <form onSubmit={requestCode} className="mt-6 space-y-4">
                <Field label={t('login.email')}>
                  <Input
                    type="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="vous@restaurant.com"
                    autoComplete="email"
                  />
                </Field>
                {error && (
                  <p role="alert" className="rounded-btn border border-danger/30 bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">
                    {error}
                  </p>
                )}
                <Button type="submit" size="lg" className="w-full" disabled={loading}>
                  {loading ? t('login.sendingCode') : t('login.sendCode')}
                </Button>
              </form>
            ) : (
              <form onSubmit={submitCode} className="mt-6 space-y-4">
                <p className="rounded-card border border-success/30 bg-success/10 px-4 py-3 text-sm font-semibold text-success">
                  {t('login.codeSent', { email })}
                </p>
                <p className="text-sm text-muted">{t('login.enterCode')}</p>
                <Field label={t('login.code')}>
                  <Input
                    inputMode="numeric"
                    required
                    value={code}
                    onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    autoComplete="one-time-code"
                    className="text-center text-2xl tracking-[0.5em]"
                  />
                </Field>
                {devCode && (
                  <p className="rounded-btn border border-secondary-border bg-secondary/50 px-3 py-2 text-xs font-semibold text-on-secondary">
                    {t('login.devCodeHint', { code: devCode })}
                  </p>
                )}
                {error && (
                  <p role="alert" className="rounded-btn border border-danger/30 bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">
                    {error}
                  </p>
                )}
                <Button type="submit" size="lg" className="w-full" disabled={loading || code.length !== 6}>
                  {loading ? t('login.verifying') : t('login.verifyCode')}
                </Button>
                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={requestCode}
                    disabled={loading}
                    className="font-semibold text-primary hover:underline"
                  >
                    {t('login.resendCode')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStep('email');
                      setCode('');
                      setError('');
                    }}
                    className="font-semibold text-muted hover:text-ink"
                  >
                    {t('login.changeEmail')}
                  </button>
                </div>
              </form>
            )}

            <NdopDivider className="my-6" />

            <Button
              type="button"
              variant="secondary"
              size="lg"
              className="w-full"
              onClick={googleLogin}
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1Z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z" />
                <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84Z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A11 11 0 0 0 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52Z" />
              </svg>
              {t('login.google')}
            </Button>
          </div>
        </main>
      </div>
    </ThemeScope>
  );
}
