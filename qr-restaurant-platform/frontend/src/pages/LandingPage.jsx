import { Link, useNavigate } from '../router';
import { Button } from '../components/ui';
import { NdopBackdrop, NdopBand, NdopDivider, NdopEmblem } from '../components/Ndop';
import { DEFAULT_THEME, ThemeScope } from '../theme/ThemeProvider';
import { useTranslation } from '../i18n/I18nProvider';
import LanguageSwitcher from '../i18n/LanguageSwitcher';

const FEATURES = [
  { number: '01', titleKey: 'landing.features.scan.title', textKey: 'landing.features.scan.text' },
  { number: '02', titleKey: 'landing.features.pay.title', textKey: 'landing.features.pay.text' },
  { number: '03', titleKey: 'landing.features.enjoy.title', textKey: 'landing.features.enjoy.text' },
];

const PHONE_DISHES = [
  {
    name: 'Poulet braisé',
    price: '4 500 F CFA',
    image: 'https://images.unsplash.com/photo-1598515214211-89d3c73ae83b?w=240&auto=format&fit=crop&q=60',
  },
  {
    name: 'Jus de bissap',
    price: '1 500 F CFA',
    image: 'https://images.unsplash.com/photo-1544145945-f90425340c7e?w=240&auto=format&fit=crop&q=60',
  },
];

function PhonePreview() {
  const { t } = useTranslation();
  return (
    <div className="relative mx-auto w-full max-w-[340px]">
      <div aria-hidden="true" className="absolute -inset-6 -z-10 rounded-[3rem] bg-secondary/70 blur-2xl" />
      <div className="rotate-1 rounded-[2.5rem] border-[7px] border-ink bg-background p-2.5 shadow-2xl">
        <div className="overflow-hidden rounded-[1.9rem] border border-line bg-surface">
          <NdopBand height="h-2" />
          <div className="flex items-center justify-between px-3 py-3">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-btn bg-primary text-base text-on-primary">
                🥘
              </span>
              <div>
                <p className="text-[11px] font-bold leading-tight text-ink">Ndop &amp; Saveurs</p>
                <p className="text-[9px] text-muted">Table 3 · Salle</p>
              </div>
            </div>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-secondary text-[10px] font-bold text-on-secondary">
              2
            </span>
          </div>
          <div className="relative mx-3 overflow-hidden rounded-card bg-primary p-3 text-on-primary">
            <NdopBackdrop opacity={0.22} />
            <p className="relative text-[9px] font-bold uppercase tracking-[0.18em] opacity-80">{t('landing.phoneWelcome')}</p>
            <p className="relative mt-1 font-display text-lg font-bold">{t('landing.phoneEnjoy')}</p>
          </div>
          <div className="grid grid-cols-2 gap-2 p-3">
            {PHONE_DISHES.map((dish) => (
              <div key={dish.name} className="overflow-hidden rounded-btn border border-line bg-surface">
                <img src={dish.image} alt="" loading="lazy" className="h-16 w-full object-cover" />
                <div className="p-2">
                  <p className="truncate text-[9px] font-bold text-ink">{dish.name}</p>
                  <div className="mt-1 flex items-center justify-between">
                    <span className="text-[9px] font-extrabold text-ink">{dish.price}</span>
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-on-primary">
                      +
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="mx-3 mb-3 flex items-center justify-between rounded-btn bg-primary px-3 py-2 text-on-primary">
            <div>
              <p className="text-[9px] opacity-80">2 {t('landing.phoneItems')}</p>
              <p className="text-sm font-extrabold">6 000 F CFA</p>
            </div>
            <span className="rounded-full bg-surface px-3 py-1.5 text-[9px] font-bold text-primary">
              {t('landing.phoneCart')}
            </span>
          </div>
        </div>
      </div>
      <p className="mt-4 text-center text-[11px] text-muted">
        {t('landing.phoneCaption')}
      </p>
    </div>
  );
}

export default function LandingPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  return (
    <ThemeScope theme={DEFAULT_THEME} className="min-h-screen">
      <div className="relative min-h-screen overflow-hidden">
        <NdopBand height="h-5" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-32 top-24 h-80 w-80 rounded-full bg-secondary/60 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 bottom-10 h-72 w-72 rounded-full bg-secondary/40 blur-3xl"
        />

        <header className="relative mx-auto flex max-w-6xl items-center justify-between px-5 py-6 sm:px-8">
          <Link to="/" className="flex items-center gap-3">
            <NdopEmblem className="text-primary" size={40} />
            <div>
              <p className="font-display text-lg font-bold leading-none text-ink">{t('landing.brand')}</p>
              <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-muted">
                {t('landing.tagline')}
              </p>
            </div>
          </Link>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <Link
              to="/login"
              className="min-h-[44px] rounded-full border border-line bg-surface px-4 py-2.5 text-xs font-bold text-ink transition-colors hover:border-primary hover:text-primary"
            >
              {t('landing.loginLink')}
            </Link>
          </div>
        </header>

        <main className="relative">
          <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 pb-14 pt-6 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14 lg:pb-20">
            <div>
              <p className="eyebrow">{t('landing.eyebrow')}</p>
              <h1 className="mt-3 font-display text-4xl font-bold leading-[1.08] text-ink sm:text-5xl lg:text-6xl">
                {t('landing.headlinePrefix')}
                <span className="text-primary">{t('landing.headlineNdop')}</span>
                {t('landing.headlineSuffix')}
              </h1>
              <p className="mt-4 max-w-lg text-base leading-relaxed text-muted">
                {t('landing.subtitle')}
              </p>
              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <Button size="lg" onClick={() => navigate('/scan')}>
                  {t('landing.scanButton')}
                </Button>
                <Button size="lg" variant="secondary" onClick={() => navigate('/scan')}>
                  {t('landing.codeButton')}
                </Button>
              </div>
              <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted">
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-success" /> {t('landing.badgeNoInstall')}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-success" /> {t('landing.badgeVerifiedPayment')}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-success" /> {t('landing.badgeLiveKitchen')}
                </span>
              </div>
            </div>
            <PhonePreview />
          </section>

          <section className="border-y border-line bg-surface/70">
            <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8">
              <div className="text-center">
                <p className="eyebrow">{t('landing.featureEyebrow')}</p>
                <h2 className="mt-2 font-display text-3xl font-bold text-ink">
                  {t('landing.featureTitle')}
                </h2>
                <NdopDivider className="mx-auto mt-4 max-w-md" />
              </div>
              <div className="mt-10 grid gap-4 md:grid-cols-3">
                {FEATURES.map((feature) => (
                  <article key={feature.number} className="card relative overflow-hidden p-6">
                    <div className="flex items-center justify-between">
                      <span className="font-display text-3xl font-bold text-primary/30">
                        {feature.number}
                      </span>
                      <span className="h-2.5 w-2.5 rotate-45 rounded-[2px] bg-primary" aria-hidden="true" />
                    </div>
                    <h3 className="mt-4 font-display text-xl font-bold text-ink">{t(feature.titleKey)}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted">{t(feature.textKey)}</p>
                  </article>
                ))}
              </div>
            </div>
          </section>

          <section className="mx-auto max-w-6xl px-5 py-14 sm:px-8">
            <div className="relative overflow-hidden rounded-card bg-primary p-7 text-on-primary shadow-soft sm:p-10">
              <NdopBackdrop opacity={0.16} />
              <div className="relative flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] opacity-75">
                    {t('landing.ctaEyebrow')}
                  </p>
                  <h2 className="mt-2 max-w-xl font-display text-2xl font-bold sm:text-3xl">
                    {t('landing.ctaTitle')}
                  </h2>
                  <p className="mt-2 max-w-lg text-sm opacity-80">
                    {t('landing.ctaText')}
                  </p>
                </div>
                <Button
                  as={Link}
                  to="/login"
                  variant="inverse"
                  size="lg"
                  className="shrink-0"
                >
                  {t('landing.ctaButton')}
                </Button>
              </div>
            </div>
          </section>
        </main>

        <footer className="relative mx-auto max-w-6xl px-5 pb-10 text-center text-xs text-muted sm:px-8">
          <NdopBand tone="light" height="h-2" className="mb-5 rounded-full" />
          <p>{t('landing.footer')}</p>
        </footer>
      </div>
    </ThemeScope>
  );
}
