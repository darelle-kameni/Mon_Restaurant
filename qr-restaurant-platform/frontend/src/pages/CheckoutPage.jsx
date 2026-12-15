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
        if (!cancelled) setLoadError(err.message || 'Menu introuvable');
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
        resultIssues.push({ key: item.key, message: `« ${item.name} » n’est plus au menu.` });
        continue;
      }
      if (!product.available) {
        resultIssues.push({ key: item.key, message: `« ${product.name} » n’est plus disponible.` });
        continue;
      }
      const selectedOptions = [];
      let optionValid = true;
      for (const chosen of item.options || []) {
        const live = (product.options || []).find((option) => option.id === chosen.id);
        if (!live) {
          resultIssues.push({
            key: item.key,
            message: `Une option de « ${product.name} » n’est plus proposée.`,
          });
          optionValid = false;
          break;
        }
        selectedOptions.push(live);
      }
      if (!optionValid) continue;
      const unitPrice =
        Number(product.price) +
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
  }, [menu, items]);

  const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const totals = computeOrderTotals({ subtotal, settings: activeSettings, paymentMethod: method });
  const priceChanged = lines.some((line) => Math.abs(line.unitPrice - line.price) > 0.005);
  const mobileEnabled = activeSettings.mobileMoneyEnabled !== false;
  const cashEnabled = activeSettings.cashEnabled !== false;

  if (!tableToken) {
    return (
      <ThemeScope theme={DEFAULT_THEME} className="min-h-screen">
        <PageTopBar title="Votre panier" subtitle="Aucune table identifiée" backTo="/" />
        <main className="mx-auto max-w-xl px-4 py-8 sm:px-6">
          <EmptyState
            icon="◇"
            title="Commencez par scanner votre table"
            text="Le panier est lié à une table précise pour que la cuisine sache où vous servir."
            action={
              <Button as={Link} to="/scan">
                Scanner le QR de ma table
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
        <PageTopBar title="Votre commande" subtitle="Vérification du menu…" backTo={`/menu/${tableToken}`} />
        <Spinner label="Vérification des disponibilités…" className="min-h-[50vh]" />
      </ThemeScope>
    );
  }

  if (loadError && !menu) {
    return (
      <ThemeScope theme={DEFAULT_THEME} className="min-h-screen">
        <PageTopBar title="Votre commande" backTo={`/menu/${tableToken}`} />
        <main className="mx-auto max-w-xl px-4 py-8 sm:px-6">
          <EmptyState
            icon="◇"
            title="Menu momentanément indisponible"
            text={loadError}
            action={
              <Button as={Link} to={`/menu/${tableToken}`} variant="secondary">
                Retour au menu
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
        <PageTopBar title="Votre commande" backTo={`/menu/${tableToken}`} />
        <main className="mx-auto max-w-xl px-4 py-8 sm:px-6">
          <EmptyState
            icon="◇"
            title="Votre panier est vide"
            text="Ajoutez vos premiers plats depuis le menu."
            action={
              <Button as={Link} to={`/menu/${tableToken}`}>
                Retour au menu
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
      setSubmitError('Entrez un numéro Mobile Money valide (8 à 15 chiffres).');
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
      setSubmitError(err.message || 'Impossible d’enregistrer la commande.');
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
        title="Votre commande"
        subtitle={`${restaurantDisplayName} · Table ${tableNumber ?? '—'}`}
        backTo={`/menu/${tableToken}`}
      />

      <main className="mx-auto w-full max-w-5xl px-4 pt-4 sm:px-6">
        <form onSubmit={submit} className="grid gap-4 lg:grid-cols-[1.25fr_0.75fr] lg:items-start">
          <div className="space-y-4">
            <Card className="p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-xl font-bold text-ink">Vos plats</h2>
                <span className="text-xs text-muted">
                  {lines.reduce((sum, line) => sum + line.quantity, 0)} article(s)
                </span>
              </div>
              {priceChanged && (
                <p className="mt-3 rounded-btn border border-secondary-border bg-secondary/50 px-3 py-2 text-xs font-semibold text-on-secondary">
                  Certains prix ont été mis à jour. Le montant affiché est le prix actuel.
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
                        <p className="mt-1 text-[11px] italic text-muted">Note : {line.notes}</p>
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
                          Retirer
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>

            {issues.length > 0 && (
              <Card className="border-danger/40 p-4">
                <h2 className="text-sm font-bold text-danger">Vérifiez votre panier</h2>
                <ul className="mt-2 space-y-1 text-xs text-ink">
                  {issues.map((issue) => (
                    <li key={`${issue.key}-${issue.message}`}>• {issue.message}</li>
                  ))}
                </ul>
                <Button type="button" variant="danger" size="sm" className="mt-3" onClick={removeIssues}>
                  Retirer les articles concernés
                </Button>
              </Card>
            )}

            <Card className="p-4 sm:p-5">
              <h2 className="font-display text-xl font-bold text-ink">Paiement</h2>
              <p className="mt-1 text-xs text-muted">
                Une commande n’est envoyée en cuisine qu’après confirmation du paiement.
              </p>
              <div className="mt-4 space-y-3">
                <MethodOption
                  active={method === 'caisse'}
                  disabled={!cashEnabled}
                  title="Payer à la caisse"
                  description="Votre commande est enregistrée. Le caissier la confirme après encaissement, puis elle part en cuisine."
                  onClick={() => setMethod('caisse')}
                />
                <MethodOption
                  active={method === 'mobile_money'}
                  disabled={!mobileEnabled}
                  title="Mobile Money"
                  description="MTN MoMo ou Orange Money. Vous confirmez le paiement sur votre téléphone."
                  onClick={() => setMethod('mobile_money')}
                />
              </div>

              {method === 'mobile_money' && (
                <div className="mt-4 space-y-4 rounded-card border border-line bg-background p-4">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-muted">Opérateur</p>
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
                  <Field label="Numéro Mobile Money" hint="Le numéro sur lequel vous recevrez la demande de paiement.">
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
                      Des frais de {Math.round(Number(activeSettings.mobileMoneyFeeRate) * 100)} %
                      s’appliquent à ce moyen de paiement. Ils sont inclus dans le total ci-contre.
                    </p>
                  )}
                </div>
              )}
            </Card>
          </div>

          <Card className="p-4 sm:p-5 lg:sticky lg:top-24">
            <h2 className="font-display text-xl font-bold text-ink">Récapitulatif</h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Sous-total</dt>
                <dd className="font-semibold text-ink">{formatPrice(subtotal, currency)}</dd>
              </div>
              {totals.tax > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Taxes</dt>
                  <dd className="font-semibold text-ink">{formatPrice(totals.tax, currency)}</dd>
                </div>
              )}
              {totals.serviceFee > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Service</dt>
                  <dd className="font-semibold text-ink">{formatPrice(totals.serviceFee, currency)}</dd>
                </div>
              )}
              {totals.paymentFee > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Frais Mobile Money</dt>
                  <dd className="font-semibold text-ink">{formatPrice(totals.paymentFee, currency)}</dd>
                </div>
              )}
              <div className="flex items-end justify-between gap-3 border-t border-line pt-3">
                <dt className="text-sm font-bold text-ink">Total à payer</dt>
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
                ? 'Enregistrement…'
                : method === 'caisse'
                  ? 'Enregistrer et payer à la caisse'
                  : 'Envoyer la demande de paiement'}
            </Button>
            <p className="mt-3 text-center text-[11px] text-muted">
              Vous pourrez suivre votre commande en direct et télécharger votre reçu.
            </p>
          </Card>
        </form>
      </main>
    </ThemeScope>
  );
}
