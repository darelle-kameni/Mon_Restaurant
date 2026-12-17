import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from '../router';
import { api } from '../lib/api';
import { useCart } from '../cart/CartProvider';
import { computeOrderTotals, makeIdempotencyKey } from '../lib/order';
import { formatPrice } from '../lib/format';
import { isValidPhone, normalizePhone } from '../lib/phone';
import { FOOD_PLACEHOLDER } from '../lib/images';
import PageTopBar from '../components/PageTopBar';
import { Button, Card, EmptyState, Field, Input, Spinner } from '../components/ui';
import { DEFAULT_THEME, ThemeScope } from '../theme/ThemeProvider';
import { useTranslation } from '../i18n/I18nProvider';

const OPERATORS = [
  { id: 'mtn', name: 'MTN MoMo', color: '#FFCC00', text: '#1B1F33' },
  { id: 'orange', name: 'Orange Money', color: '#FF7900', text: '#FFFFFF' },
];

function MethodOption({ active, disabled, title, description, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={`flex w-full items-start gap-3 rounded-card border p-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
        active ? 'border-primary bg-secondary/40 shadow-soft' : 'border-line bg-surface hover:border-primary/50'
      }`}
    >
      <span
        aria-hidden="true"
        className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
          active ? 'border-primary' : 'border-line'
        }`}
      >
        {active && <span className="h-2.5 w-2.5 rounded-full bg-primary" />}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-bold text-ink">{title}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-muted">{description}</span>
      </span>
    </button>
  );
}

export default function CheckoutPage() {
  const navigate = useNavigate();
  const cart = useCart();
  const { t } = useTranslation();
  const {
    tableToken,
    items,
    restaurantName,
    tableNumber,
    currency: cartCurrency,
    settings: cartSettings,
    setTableContext,
    incQty,
    decQty,
    removeItem,
    clearCart,
  } = cart;

  const [menu, setMenu] = useState(null);
  const [loading, setLoading] = useState(Boolean(tableToken));
  const [loadError, setLoadError] = useState('');
  const [method, setMethod] = useState('caisse');
  const [operator, setOperator] = useState('mtn');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const idempotencyRef = useRef(makeIdempotencyKey());

  useEffect(() => {
    if (!tableToken) return undefined;
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    api(`/api/public/table/${encodeURIComponent(tableToken)}`, { auth: false })
      .then((result) => {
        if (cancelled) return;
        setMenu(result);
        setTableContext({
          tableToken,
          restaurantName: result.restaurant.name,
          tableNumber: result.table.number,
          currency: result.restaurant.currency,
          settings: result.restaurant.settings,
        });
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err.message || t('publicMenu.notFound'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tableToken, setTableContext]);

  const activeSettings = menu?.restaurant?.settings || cartSettings || {};
  const currency = menu?.restaurant?.currency || cartCurrency || 'XOF';
  const restaurantDisplayName = menu?.restaurant?.name || restaurantName || 'Restaurant';

  useEffect(() => {
    if (!menu) return;
    const cashEnabled = activeSettings.cashEnabled !== false;
    const mobileEnabled = activeSettings.mobileMoneyEnabled !== false;
    if (method === 'caisse' && !cashEnabled && mobileEnabled) setMethod('mobile_money');
    if (method === 'mobile_money' && !mobileEnabled && cashEnabled) setMethod('caisse');
  }, [menu, activeSettings, method]);

  useEffect(() => {
    idempotencyRef.current = makeIdempotencyKey();
    setSubmitError('');
  }, [method]);

  const { lines, issues } = useMemo(() => {
    const resultLines = [];
    const resultIssues = [];
    if (!menu) return { lines: resultLines, issues: resultIssues };
    const productMap = new Map();
    for (const category of menu.categories) {
      for (const product of category.products) productMap.set(product.id, product);
    }
    for (const item of items) {
      const product = productMap.get(item.productId);
      if (!product) {
        resultIssues.push({ key: item.key, message: t('checkout.notInMenu', { name: item.name }) });
        continue;
      }
      if (!product.available) {
        resultIssues.push({ key: item.key, message: t('checkout.notAvailable', { name: product.name }) });
        continue;
      }
      let basePrice = Number(product.price);
      if (item.variantId) {
        const variant = (product.variants || []).find((v) => v.id === item.variantId);
        if (!variant) {
          resultIssues.push({
            key: item.key,
            message: t('checkout.variantRemoved', { name: product.name }),
          });
          continue;
        }
        basePrice = Number(variant.price);
      }
      const selectedOptions = [];
      let optionValid = true;
      for (const chosen of item.options || []) {
        const live = (product.options || []).find((option) => option.id === chosen.id);
        if (!live) {
          resultIssues.push({
            key: item.key,
            message: t('checkout.optionRemoved', { name: product.name }),
          });
          optionValid = false;
          break;
        }
        selectedOptions.push(live);
      }
      if (!optionValid) continue;
      const unitPrice =
        basePrice +
        selectedOptions.reduce((sum, option) => sum + Number(option.price || 0), 0);
      resultLines.push({
        ...item,
        unitPrice,
        selectedOptions,
        lineTotal: unitPrice * item.quantity,
        product,
      });
    }
    return { lines: resultLines, issues: resultIssues };
  }, [menu, items, t]);

  const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const totals = computeOrderTotals({ subtotal, settings: activeSettings, paymentMethod: method });
  const priceChanged = lines.some((line) => Math.abs(line.unitPrice - line.price) > 0.005);
  const mobileEnabled = activeSettings.mobileMoneyEnabled !== false;
  const cashEnabled = activeSettings.cashEnabled !== false;

  if (!tableToken) {
    return (
      <ThemeScope theme={DEFAULT_THEME} className="min-h-screen">
        <PageTopBar title={t('checkout.cart')} subtitle={t('checkout.noTable')} backTo="/" />
        <main className="mx-auto max-w-xl px-4 py-8 sm:px-6">
          <EmptyState
            icon="◇"
            title={t('checkout.noTableTitle')}
            text={t('checkout.noTableText')}
            action={
              <Button as={Link} to="/scan">
                {t('checkout.scanQr')}
              </Button>
            }
          />
        </main>
      </ThemeScope>
    );
  }

  if (loading && !menu) {
    return (
      <ThemeScope theme={DEFAULT_THEME} className="min-h-screen">
        <PageTopBar title={t('checkout.order')} subtitle={t('checkout.verifying')} backTo={`/menu/${tableToken}`} />
        <Spinner label={t('checkout.verifyingLabel')} className="min-h-[50vh]" />
      </ThemeScope>
    );
  }

  if (loadError && !menu) {
    return (
      <ThemeScope theme={DEFAULT_THEME} className="min-h-screen">
        <PageTopBar title={t('checkout.order')} backTo={`/menu/${tableToken}`} />
        <main className="mx-auto max-w-xl px-4 py-8 sm:px-6">
          <EmptyState
            icon="◇"
            title={t('checkout.menuUnavailable')}
            text={loadError}
            action={
              <Button as={Link} to={`/menu/${tableToken}`} variant="secondary">
                {t('checkout.backToMenu')}
              </Button>
            }
          />
        </main>
      </ThemeScope>
    );
  }

  if (items.length === 0) {
    return (
      <ThemeScope theme={DEFAULT_THEME} className="min-h-screen">
        <PageTopBar title={t('checkout.order')} backTo={`/menu/${tableToken}`} />
        <main className="mx-auto max-w-xl px-4 py-8 sm:px-6">
          <EmptyState
            icon="◇"
            title={t('checkout.emptyCart')}
            text={t('checkout.emptyCartText')}
            action={
              <Button as={Link} to={`/menu/${tableToken}`}>
                {t('checkout.backToMenu')}
              </Button>
            }
          />
        </main>
      </ThemeScope>
    );
  }

  const theme = { ...DEFAULT_THEME, ...(activeSettings.theme || {}) };

  const submit = async (event) => {
    event.preventDefault();
    if (issues.length > 0) return;
    if (method === 'mobile_money' && !isValidPhone(phone)) {
      setSubmitError(t('checkout.invalidPhone'));
      return;
    }
    setSubmitting(true);
    setSubmitError('');
    try {
      const payload = {
        paymentMethod: method,
        idempotencyKey: idempotencyRef.current,
        items: lines.map((line) => ({
          productId: line.productId,
          quantity: line.quantity,
          options: line.selectedOptions.map((option) => option.id),
          variantId: line.variantId || undefined,
          notes: line.notes || undefined,
        })),
      };
      if (method === 'mobile_money') {
        payload.operator = operator;
        payload.phone = normalizePhone(phone);
      }
      const result = await api(`/api/public/table/${encodeURIComponent(tableToken)}/orders`, {
        method: 'POST',
        auth: false,
        body: payload,
      });
      clearCart();
      navigate(`/order/${result.trackingToken}`, { replace: true });
    } catch (err) {
      setSubmitError(err.message || t('checkout.submitError'));
      idempotencyRef.current = makeIdempotencyKey();
    } finally {
      setSubmitting(false);
    }
  };

  const removeIssues = () => {
    for (const issue of issues) removeItem(issue.key);
  };

  return (
    <ThemeScope theme={theme} className="min-h-screen pb-12">
      <PageTopBar
        title={t('checkout.order')}
        subtitle={`${restaurantDisplayName} · ${t('common.table')} ${tableNumber ?? '—'}`}
        backTo={`/menu/${tableToken}`}
      />

      <main className="mx-auto w-full max-w-5xl px-4 pt-4 sm:px-6">
        <form onSubmit={submit} className="grid gap-4 lg:grid-cols-[1.25fr_0.75fr] lg:items-start">
          <div className="space-y-4">
            <Card className="p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-xl font-bold text-ink">{t('checkout.yourDishes')}</h2>
                <span className="text-xs text-muted">
                  {lines.reduce((sum, line) => sum + line.quantity, 0)} {t('checkout.items')}
                </span>
              </div>
              {priceChanged && (
                <p className="mt-3 rounded-btn border border-secondary-border bg-secondary/50 px-3 py-2 text-xs font-semibold text-on-secondary">
                  {t('checkout.priceChanged')}
                </p>
              )}
              <ul className="mt-3 divide-y divide-line">
                {lines.map((line) => (
                  <li key={line.key} className="flex gap-3 py-4">
                    <img
                      src={line.product.photoUrl || FOOD_PLACEHOLDER}
                      alt=""
                      className="h-20 w-20 shrink-0 rounded-btn bg-secondary object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-bold leading-snug text-ink">{line.product.name}</p>
                        <p className="shrink-0 text-sm font-extrabold text-ink">
                          {formatPrice(line.lineTotal, currency)}
                        </p>
                      </div>
                      {line.variantName && (
                        <p className="mt-0.5 text-[11px] font-semibold text-primary">{line.variantName}</p>
                      )}
                      {line.selectedOptions.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {line.selectedOptions.map((option) => (
                            <span
                              key={option.id}
                              className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-semibold text-on-secondary"
                            >
                              {option.name}
                              {Number(option.price) > 0
                                ? ` +${formatPrice(option.price, currency)}`
                                : ''}
                            </span>
                          ))}
                        </div>
                      )}
                      {line.notes && (
                        <p className="mt-1 text-[11px] italic text-muted">{t('common.note')} : {line.notes}</p>
                      )}
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <div className="flex items-center rounded-full border border-line bg-background p-0.5">
                          <button
                            type="button"
                            onClick={() => decQty(line.key)}
                            aria-label={`Retirer un ${line.product.name}`}
                            className="flex h-10 w-10 items-center justify-center rounded-full text-xl font-bold text-primary"
                          >
                            −
                          </button>
                          <span className="min-w-7 text-center text-sm font-bold text-ink">
                            {line.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => incQty(line.key)}
                            aria-label={`Ajouter un ${line.product.name}`}
                            className="flex h-10 w-10 items-center justify-center rounded-full text-xl font-bold text-primary"
                          >
                            +
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(line.key)}
                          className="min-h-[40px] rounded-full px-3 text-xs font-semibold text-danger hover:bg-danger/10"
                        >
                          {t('menu.remove')}
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>

            {issues.length > 0 && (
              <Card className="border-danger/40 p-4">
                <h2 className="text-sm font-bold text-danger">{t('checkout.checkCart')}</h2>
                <ul className="mt-2 space-y-1 text-xs text-ink">
                  {issues.map((issue) => (
                    <li key={`${issue.key}-${issue.message}`}>• {issue.message}</li>
                  ))}
                </ul>
                <Button type="button" variant="danger" size="sm" className="mt-3" onClick={removeIssues}>
                  {t('checkout.removeItems')}
                </Button>
              </Card>
            )}

            <Card className="p-4 sm:p-5">
              <h2 className="font-display text-xl font-bold text-ink">{t('checkout.payment')}</h2>
              <p className="mt-1 text-xs text-muted">
                {t('checkout.paymentHint')}
              </p>
              <div className="mt-4 space-y-3">
                <MethodOption
                  active={method === 'caisse'}
                  disabled={!cashEnabled}
                  title={t('checkout.payCounter')}
                  description={t('checkout.payCounterText')}
                  onClick={() => setMethod('caisse')}
                />
                <MethodOption
                  active={method === 'mobile_money'}
                  disabled={!mobileEnabled}
                  title={t('checkout.mobileMoney')}
                  description={t('checkout.mobileMoneyText')}
                  onClick={() => setMethod('mobile_money')}
                />
              </div>

              {method === 'mobile_money' && (
                <div className="mt-4 space-y-4 rounded-card border border-line bg-background p-4">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-muted">{t('checkout.operator')}</p>
                    <div className="mt-2 flex gap-2">
                      {OPERATORS.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setOperator(item.id)}
                          aria-pressed={operator === item.id}
                          className={`flex min-h-[48px] flex-1 items-center gap-2 rounded-btn border px-3 text-xs font-bold transition-colors ${
                            operator === item.id
                              ? 'border-primary bg-surface shadow-soft'
                              : 'border-line bg-surface text-muted'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className="flex h-8 w-8 items-center justify-center rounded-full text-[9px] font-extrabold"
                            style={{ backgroundColor: item.color, color: item.text }}
                          >
                            {item.id === 'mtn' ? 'MTN' : 'OM'}
                          </span>
                          {item.name}
                        </button>
                      ))}
                    </div>
                  </div>
                  <Field label={t('checkout.phone')} hint={t('checkout.phoneHint')}>
                    <Input
                      type="tel"
                      inputMode="numeric"
                      value={phone}
                      onChange={(event) => setPhone(event.target.value)}
                      placeholder="07 00 00 00 00"
                      autoComplete="tel"
                    />
                  </Field>
                  {Number(activeSettings.mobileMoneyFeeRate || 0) > 0 && (
                    <p className="text-[11px] text-muted">
                      {t('checkout.feeNote', {
                        rate: Math.round(Number(activeSettings.mobileMoneyFeeRate) * 100),
                      })}
                    </p>
                  )}
                </div>
              )}
            </Card>
          </div>

          <Card className="p-4 sm:p-5 lg:sticky lg:top-24">
            <h2 className="font-display text-xl font-bold text-ink">{t('checkout.summary')}</h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">{t('checkout.subtotal')}</dt>
                <dd className="font-semibold text-ink">{formatPrice(subtotal, currency)}</dd>
              </div>
              {totals.tax > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">{t('checkout.taxes')}</dt>
                  <dd className="font-semibold text-ink">{formatPrice(totals.tax, currency)}</dd>
                </div>
              )}
              {totals.serviceFee > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">{t('checkout.service')}</dt>
                  <dd className="font-semibold text-ink">{formatPrice(totals.serviceFee, currency)}</dd>
                </div>
              )}
              {totals.paymentFee > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">{t('checkout.mobileFee')}</dt>
                  <dd className="font-semibold text-ink">{formatPrice(totals.paymentFee, currency)}</dd>
                </div>
              )}
              <div className="flex items-end justify-between gap-3 border-t border-line pt-3">
                <dt className="text-sm font-bold text-ink">{t('checkout.totalToPay')}</dt>
                <dd className="text-2xl font-extrabold text-ink">{formatPrice(totals.total, currency)}</dd>
              </div>
            </dl>
            {submitError && (
              <p role="alert" className="mt-4 rounded-btn border border-danger/30 bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">
                {submitError}
              </p>
            )}
            <Button
              type="submit"
              size="lg"
              className="mt-5 w-full"
              disabled={submitting || issues.length > 0 || !menu}
            >
              {submitting
                ? t('common.saving')
                : method === 'caisse'
                  ? t('checkout.submitCounter')
                  : t('checkout.submitMobile')}
            </Button>
            <p className="mt-3 text-center text-[11px] text-muted">
              {t('checkout.submitNote')}
            </p>
          </Card>
        </form>
      </main>
    </ThemeScope>
  );
}
