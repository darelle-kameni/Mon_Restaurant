import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from '../router';
import { api } from '../lib/api';
import { API_URL } from '../lib/config';
import { useCart } from '../cart/CartProvider';
import { formatPrice } from '../lib/format';
import { isValidPhone, normalizePhone } from '../lib/phone';
import PageTopBar from '../components/PageTopBar';
import { Badge, Button, Card, Field, Input, Spinner } from '../components/ui';
import { DEFAULT_THEME, ThemeScope } from '../theme/ThemeProvider';

const OPERATORS = [
  { id: 'mtn', label: 'MTN MoMo', color: '#FFCC00', text: '#1B1F33' },
  { id: 'orange', label: 'Orange Money', color: '#FF7900', text: '#FFFFFF' },
];

const STATUS_META = {
  attente_caisse: {
    label: 'En attente de paiement à la caisse',
    title: 'Votre commande est enregistrée.',
    text: 'Veuillez vous rendre à la caisse pour effectuer votre paiement. Présentez votre numéro de commande au caissier.',
    tone: 'warning',
  },
  attente_mm: {
    label: 'Paiement Mobile Money en cours',
    title: 'Confirmez sur votre téléphone.',
    text: 'Une demande de paiement a été envoyée. La commande partira en cuisine dès la confirmation.',
    tone: 'warning',
  },
  echec: {
    label: 'Paiement non abouti',
    title: 'Le paiement n’a pas abouti.',
    text: 'Votre commande est conservée. Réessayez le Mobile Money ou payez à la caisse.',
    tone: 'danger',
  },
  paye: {
    label: 'Payé',
    title: 'Paiement confirmé.',
    text: 'Votre commande est transmise à la cuisine.',
    tone: 'success',
  },
  en_preparation: {
    label: 'En préparation',
    title: 'En cuisine.',
    text: 'L’équipe prépare votre commande.',
    tone: 'primary',
  },
  prete: {
    label: 'Prête',
    title: 'C’est prêt !',
    text: 'Votre commande vous attend. Le personnel va la servir.',
    tone: 'primary',
  },
  servie: {
    label: 'Servie',
    title: 'Bon appétit.',
    text: 'Votre commande a été servie.',
    tone: 'success',
  },
  cloturee: {
    label: 'Clôturée',
    title: 'Commande terminée.',
    text: 'Merci de votre visite.',
    tone: 'neutral',
  },
  annulee: {
    label: 'Annulée',
    title: 'Commande annulée.',
    text: 'Contactez le personnel si vous avez une question.',
    tone: 'danger',
  },
};

const STEPS = [
  { key: 'paye', label: 'Payé' },
  { key: 'en_preparation', label: 'En préparation' },
  { key: 'prete', label: 'Prête' },
  { key: 'servie', label: 'Servie' },
];

function stepIndex(status) {
  const index = STEPS.findIndex((step) => step.key === status);
  return index === -1 ? (status === 'cloturee' ? STEPS.length : -1) : index;
}

export default function OrderTrackingPage({ trackingToken }) {
  const cart = useCart();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [operator, setOperator] = useState('mtn');
  const [phone, setPhone] = useState('');
  const [actionError, setActionError] = useState('');
  const [working, setWorking] = useState(false);

  const load = useCallback(async () => {
    try {
      const result = await api(`/api/public/order/${encodeURIComponent(trackingToken)}`, {
        auth: false,
      });
      setData(result);
      setError('');
    } catch (err) {
      setError(err.message || 'Commande introuvable');
    } finally {
      setLoading(false);
    }
  }, [trackingToken]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  const status = data?.order?.status;
  useEffect(() => {
    if (!data) return undefined;
    if (['cloturee', 'annulee'].includes(status)) return undefined;
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, [data, status, load]);

  const theme = useMemo(
    () => ({
      ...DEFAULT_THEME,
      ...(data?.restaurant?.settings?.theme || {}),
    }),
    [data]
  );

  const retryMobile = async () => {
    if (!isValidPhone(phone)) {
      setActionError('Entrez un numéro Mobile Money valide.');
      return;
    }
    setWorking(true);
    setActionError('');
    try {
      await api(`/api/public/order/${encodeURIComponent(trackingToken)}/pay/mobile_money`, {
        method: 'POST',
        auth: false,
        body: { operator, phone: normalizePhone(phone) },
      });
      await load();
    } catch (err) {
      setActionError(err.message || 'Impossible de relancer le paiement.');
    } finally {
      setWorking(false);
    }
  };

  const switchToCash = async () => {
    setWorking(true);
    setActionError('');
    try {
      await api(`/api/public/order/${encodeURIComponent(trackingToken)}/pay/cash`, {
        method: 'POST',
        auth: false,
        body: {},
      });
      await load();
    } catch (err) {
      setActionError(err.message || 'Impossible de passer au paiement caisse.');
    } finally {
      setWorking(false);
    }
  };

  if (loading && !data) {
    return (
      <ThemeScope theme={DEFAULT_THEME} className="min-h-screen">
        <PageTopBar title="Suivi de commande" subtitle="Chargement…" backTo="/" />
        <Spinner label="Retrouvons votre commande…" className="min-h-[50vh]" />
      </ThemeScope>
    );
  }

  if (error && !data) {
    return (
      <ThemeScope theme={DEFAULT_THEME} className="min-h-screen">
        <PageTopBar title="Commande introuvable" backTo="/" />
        <main className="mx-auto max-w-xl px-4 py-8 sm:px-6">
          <Card className="p-6 text-center">
            <h2 className="font-display text-xl font-bold text-ink">Lien invalide ou expiré</h2>
            <p className="mt-2 text-sm text-muted">{error}</p>
            <Button as={Link} to="/" className="mt-5">
              Retour à l’accueil
            </Button>
          </Card>
        </main>
      </ThemeScope>
    );
  }

  if (!data) return null;
  const { order, payment, history, restaurant } = data;
  const meta = STATUS_META[order.status] || STATUS_META.attente_caisse;
  const currency = order.currency || restaurant?.currency || 'XOF';
  const currentStep = stepIndex(order.status);
  const paid = Boolean(order.paidAt);
  const canSwitch = ['attente_mm', 'attente_caisse', 'echec'].includes(order.status);
  const isPending = ['attente_mm', 'attente_caisse'].includes(order.status);
  const restName = restaurant?.name || '';

  return (
    <ThemeScope theme={theme} className="min-h-screen">
      <PageTopBar
        title="Suivi de commande"
        subtitle={`${restName} · Commande ${order.number}`}
        backTo={cart.tableToken ? `/menu/${cart.tableToken}` : '/'}
      />
      <main className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6">
        <Card className={`overflow-hidden ${order.status === 'echec' || order.status === 'annulee' ? 'border-danger/30' : ''}`}>
          <div className="flex flex-wrap items-start justify-between gap-3 p-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={meta.tone}>{meta.label}</Badge>
                <span className="text-xs text-muted">Table {order.tableNumber ?? '—'}</span>
              </div>
              <h2 className="mt-3 font-display text-2xl font-bold leading-tight text-ink">
                {meta.title}
              </h2>
              <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted">{meta.text}</p>
              {order.status === 'attente_caisse' && (
                <div className="mt-4 rounded-card border border-primary/20 bg-secondary/40 p-4">
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted">
                    Numéro de commande à présenter
                  </p>
                  <p className="mt-1 font-display text-3xl font-bold text-ink">{order.number}</p>
                </div>
              )}
              {order.status === 'attente_mm' && payment && (
                <p className="mt-3 text-xs text-muted">
                  {payment.operator === 'mtn' ? 'MTN MoMo' : 'Orange Money'} · {payment.phone}
                </p>
              )}
            </div>
            <div className="text-right">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Total</p>
              <p className="text-2xl font-extrabold text-ink">{formatPrice(order.total, currency)}</p>
            </div>
          </div>

          {isPending && (
            <div className="flex items-center gap-3 border-t border-line bg-background px-5 py-3 text-xs text-muted">
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-line border-t-primary" />
              Mise à jour automatique en cours…
            </div>
          )}
        </Card>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Card className="p-5">
            <h3 className="font-display text-lg font-bold text-ink">Votre commande</h3>
            <ul className="mt-3 divide-y divide-line">
              {order.items.map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">
                      {item.quantity} × {item.productName}
                    </p>
                    {item.options?.length > 0 && (
                      <p className="mt-0.5 text-[11px] text-muted">
                        {item.options.map((option) => option.name).join(' · ')}
                      </p>
                    )}
                    {item.notes && <p className="mt-0.5 text-[11px] italic text-muted">Note : {item.notes}</p>}
                  </div>
                  <span className="shrink-0 text-sm font-extrabold text-ink">
                    {formatPrice(item.lineTotal, currency)}
                  </span>
                </li>
              ))}
            </ul>
            <dl className="mt-3 space-y-1.5 border-t border-line pt-3 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Sous-total</dt>
                <dd className="font-semibold text-ink">{formatPrice(order.subtotal, currency)}</dd>
              </div>
              {order.tax > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Taxes</dt>
                  <dd className="font-semibold text-ink">{formatPrice(order.tax, currency)}</dd>
                </div>
              )}
              {order.serviceFee > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Service</dt>
                  <dd className="font-semibold text-ink">{formatPrice(order.serviceFee, currency)}</dd>
                </div>
              )}
              {order.paymentFee > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Frais Mobile Money</dt>
                  <dd className="font-semibold text-ink">{formatPrice(order.paymentFee, currency)}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3 border-t border-line pt-2">
                <dt className="font-bold text-ink">Total</dt>
                <dd className="font-extrabold text-ink">{formatPrice(order.total, currency)}</dd>
              </div>
            </dl>
          </Card>

          <div className="space-y-4">
            <Card className="p-5">
              <h3 className="font-display text-lg font-bold text-ink">Avancement</h3>
              {currentStep < 0 ? (
                <p className="mt-3 text-sm text-muted">
                  {meta.text}
                </p>
              ) : (
                <ol className="mt-4 space-y-4">
                  {STEPS.map((step, index) => {
                    const done = index < currentStep || (index <= currentStep && paid && index === currentStep);
                    const active = index === currentStep;
                    return (
                      <li key={step.key} className="flex items-center gap-3">
                        <span
                          className={`flex h-7 w-7 items-center justify-center rounded-full border-2 text-[11px] font-bold ${
                            done
                              ? 'border-primary bg-primary text-on-primary'
                              : active
                                ? 'border-primary bg-surface text-primary'
                                : 'border-line bg-surface text-muted'
                          }`}
                        >
                          {done ? '✓' : index + 1}
                        </span>
                        <span className={`text-sm ${active ? 'font-bold text-ink' : 'text-muted'}`}>
                          {step.label}
                        </span>
                        {active && isPending === false && (
                          <span className="ml-auto text-[10px] font-bold uppercase tracking-wide text-primary">
                            en cours
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}
              {history?.length > 0 && (
                <p className="mt-4 text-[11px] text-muted">
                  Dernière mise à jour : {new Date(history[history.length - 1].createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                </p>
              )}
            </Card>

            {canSwitch && (
              <Card className="p-5">
                <h3 className="font-display text-lg font-bold text-ink">Paiement</h3>
                {order.status === 'echec' && (
                  <p className="mt-1 text-xs text-danger">
                    Le paiement précédent n’a pas abouti. Choisissez une nouvelle tentative.
                  </p>
                )}
                <div className="mt-3">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted">Mobile Money</p>
                  <div className="mt-2 flex gap-2">
                    {OPERATORS.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setOperator(item.id)}
                        aria-pressed={operator === item.id}
                        className={`flex min-h-[44px] flex-1 items-center gap-2 rounded-btn border px-2 text-[11px] font-bold ${
                          operator === item.id ? 'border-primary bg-secondary/40' : 'border-line text-muted'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="flex h-7 w-7 items-center justify-center rounded-full text-[8px] font-extrabold"
                          style={{ backgroundColor: item.color, color: item.text }}
                        >
                          {item.id === 'mtn' ? 'MTN' : 'OM'}
                        </span>
                        {item.label}
                      </button>
                    ))}
                  </div>
                  <Field label="Numéro" className="mt-3">
                    <Input
                      type="tel"
                      inputMode="numeric"
                      value={phone}
                      onChange={(event) => setPhone(event.target.value)}
                      placeholder="07 00 00 00 00"
                    />
                  </Field>
                  <Button
                    type="button"
                    className="mt-3 w-full"
                    disabled={working}
                    onClick={retryMobile}
                  >
                    {working ? 'Envoi…' : order.status === 'echec' ? 'Réessayer le paiement' : 'Payer par Mobile Money'}
                  </Button>
                  {order.status !== 'attente_caisse' && (
                    <Button
                      type="button"
                      variant="secondary"
                      className="mt-2 w-full"
                      disabled={working}
                      onClick={switchToCash}
                    >
                      Payer plutôt à la caisse
                    </Button>
                  )}
                </div>
                {actionError && (
                  <p role="alert" className="mt-3 rounded-btn border border-danger/30 bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">
                    {actionError}
                  </p>
                )}
              </Card>
            )}
          </div>
        </div>

        {paid && (
          <Card className="mt-4 flex flex-col items-center justify-between gap-3 p-5 sm:flex-row">
            <div>
              <p className="text-sm font-bold text-ink">Votre reçu est disponible</p>
              <p className="text-xs text-muted">Téléchargez-le ou imprimez-le depuis votre navigateur.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                as="a"
                href={`${API_URL}/api/public/order/${encodeURIComponent(trackingToken)}/receipt.pdf`}
                target="_blank"
                rel="noreferrer"
                variant="secondary"
                size="sm"
              >
                Télécharger le reçu
              </Button>
              {cart.tableToken && (
                <Button as={Link} to={`/menu/${cart.tableToken}`} size="sm">
                  Commander à nouveau
                </Button>
              )}
            </div>
          </Card>
        )}
      </main>
    </ThemeScope>
  );
}
