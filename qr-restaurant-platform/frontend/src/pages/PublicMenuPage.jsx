import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from '../router';
import { api } from '../lib/api';
import { useCart } from '../cart/CartProvider';
import { formatPrice } from '../lib/format';
import DishCard from '../components/DishCard';
import ProductSheet from '../components/ProductSheet';
import CartBar from '../components/CartBar';
import PageTopBar from '../components/PageTopBar';
import { NdopBackdrop, RestaurantMark } from '../components/Ndop';
import { Button, EmptyState, Spinner } from '../components/ui';
import { DEFAULT_THEME, ThemeScope } from '../theme/ThemeProvider';
import { useTranslation } from '../i18n/I18nProvider';

export default function PublicMenuPage({ token }) {
  const navigate = useNavigate();
  const cart = useCart();
  const { t } = useTranslation();
  const {
    setTableContext,
    items,
    count,
    subtotal,
    currency: cartCurrency,
    quantityForProduct,
    addItem,
    decQty,
  } = cart;

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeCategory, setActiveCategory] = useState(null);
  const [sheetProduct, setSheetProduct] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api(`/api/public/table/${encodeURIComponent(token)}`, { auth: false });
      setData(result);
      setActiveCategory((previous) => {
        if (previous && result.categories.some((category) => category.id === previous)) {
          return previous;
        }
        return result.categories[0]?.id || null;
      });
      setTableContext({
        tableToken: token,
        restaurantName: result.restaurant.name,
        tableNumber: result.table.number,
        currency: result.restaurant.currency,
        settings: result.restaurant.settings,
      });
    } catch (err) {
      setError(err.message || t('publicMenu.notFound'));
    } finally {
      setLoading(false);
    }
  }, [token, setTableContext, t]);

  useEffect(() => {
    load();
  }, [load]);

  const theme = useMemo(
    () => ({
      ...DEFAULT_THEME,
      ...(data?.restaurant?.settings?.theme || {}),
      restaurantName: data?.restaurant?.name || DEFAULT_THEME.restaurantName,
    }),
    [data]
  );

  const category = useMemo(
    () => data?.categories.find((item) => item.id === activeCategory) || data?.categories[0] || null,
    [data, activeCategory]
  );

  const currency = data?.restaurant?.currency || cartCurrency || 'XOF';

  if (loading && !data) {
    return (
      <ThemeScope theme={DEFAULT_THEME} className="min-h-screen">
        <PageTopBar title={t('publicMenu.loading')} subtitle={t('publicMenu.loadingSub')} backTo="/" />
        <Spinner label={t('publicMenu.preparing')} className="min-h-[50vh]" />
      </ThemeScope>
    );
  }

  if (error && !data) {
    return (
      <ThemeScope theme={DEFAULT_THEME} className="min-h-screen">
        <PageTopBar title={t('publicMenu.notFound')} subtitle={t('publicMenu.notFoundSub')} backTo="/" />
        <main className="mx-auto max-w-xl px-4 py-8 sm:px-6">
          <EmptyState
            icon="◇"
            title={t('publicMenu.invalidQr')}
            text={error}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={load}>{t('publicMenu.retry')}</Button>
                <Button as={Link} to="/scan" variant="secondary">
                  {t('publicMenu.scanOther')}
                </Button>
              </div>
            }
          />
        </main>
      </ThemeScope>
    );
  }

  if (!data) return null;

  const restaurant = data.restaurant;
  const table = data.table;

  const decProduct = (product) => {
    const lastItem = [...items].reverse().find((item) => item.productId === product.id);
    if (lastItem) decQty(lastItem.key);
  };

  return (
    <ThemeScope theme={theme} className="min-h-screen pb-36">
      <PageTopBar
        left={<RestaurantMark logo={theme.logo} />}
        restaurantName={restaurant.name}
        title={`${t('common.table')} ${table.number}`}
        subtitle={table.zone ? `${table.zone} · ${t('publicMenu.restaurantMenu')}` : t('publicMenu.restaurantMenu')}
        right={
          <Link
            to="/cart"
            aria-label={t('landing.phoneCart')}
            className="relative flex h-11 shrink-0 items-center gap-2 rounded-full border border-line bg-surface px-3 text-xs font-bold text-ink transition-colors hover:border-primary"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 8h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8L5 8Z" />
              <path d="M9 8V6a3 3 0 0 1 6 0v2" />
            </svg>
            <span className="hidden sm:inline">{t('publicMenu.cart')}</span>
            {count > 0 && (
              <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-on-primary">
                {count}
              </span>
            )}
          </Link>
        }
      />

      <main className="mx-auto w-full max-w-5xl px-4 pt-4 sm:px-6">
        <section className="relative overflow-hidden rounded-card bg-primary p-5 text-on-primary shadow-soft">
          {theme.ndop !== false && <NdopBackdrop opacity={0.18} />}
          <div className="relative flex items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] opacity-75">
                {t('publicMenu.welcome')}
              </p>
              <h2 className="mt-1 font-display text-2xl font-bold sm:text-3xl">{restaurant.name}</h2>
              <p className="mt-1 max-w-md text-xs opacity-80 sm:text-sm">
                {t('publicMenu.chooseHint')}
              </p>
            </div>
            <span
              aria-hidden="true"
              className="hidden h-16 w-16 shrink-0 items-center justify-center rounded-full border border-on-primary/30 text-3xl sm:flex"
            >
              {theme.logo || '🥘'}
            </span>
          </div>
        </section>

        {data.categories.length === 0 ? (
          <div className="mt-6">
            <EmptyState
              icon="◇"
              title={t('publicMenu.menuPreparing')}
              text={t('publicMenu.menuPreparingText')}
            />
          </div>
        ) : (
          <>
            <nav aria-label={t('publicMenu.categories')} className="mt-4">
              <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
                {data.categories.map((item) => {
                  const active = item.id === category?.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveCategory(item.id)}
                      aria-pressed={active}
                      className={`min-h-[44px] shrink-0 rounded-full border px-4 text-xs font-bold transition-colors ${
                        active
                          ? 'border-primary bg-primary text-on-primary'
                          : 'border-line bg-surface text-ink hover:border-primary hover:text-primary'
                      }`}
                    >
                      {item.name}
                    </button>
                  );
                })}
              </div>
            </nav>

            {category && (
              <section className="mt-5">
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <p className="eyebrow">{t('publicMenu.theMenu')}</p>
                    <h2 className="mt-1 font-display text-2xl font-bold text-ink">{category.name}</h2>
                  </div>
                  <span className="pb-1 text-xs text-muted">
                    {category.products.length} {t('publicMenu.dishes')}
                  </span>
                </div>
                {category.products.length === 0 ? (
                  <div className="mt-4">
                    <EmptyState
                      icon="◇"
                      title={t('publicMenu.noDishes')}
                      text={t('publicMenu.noDishesText')}
                    />
                  </div>
                ) : (
                  <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                    {category.products.map((product) => (
                      <DishCard
                        key={product.id}
                        product={product}
                        quantity={quantityForProduct(product.id)}
                        currency={currency}
                        onAdd={(item) => addItem(item, 1, [], '')}
                        onOpen={setSheetProduct}
                        onDecProduct={decProduct}
                      />
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        )}

        <p className="mt-10 text-center text-[11px] text-muted">
          {t('publicMenu.footer')}
        </p>
      </main>

      <ProductSheet
        product={sheetProduct}
        currency={currency}
        onClose={() => setSheetProduct(null)}
        onAdd={(product, quantity, options, notes, variant) => addItem(product, quantity, options, notes, variant)}
      />

      <CartBar
        count={count}
        subtotal={subtotal}
        currency={currency}
        onOpen={() => navigate('/cart')}
      />
    </ThemeScope>
  );
}
