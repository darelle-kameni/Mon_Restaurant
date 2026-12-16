import { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { api } from '../lib/api';
import { SOCKET_URL } from '../lib/config';
import { useAuth } from '../auth/AuthProvider';
import { formatDateTime, formatPrice } from '../lib/format';
import StaffLayout from '../components/StaffLayout';
import { Badge, Card, EmptyState, Spinner } from '../components/ui';

const STATUS_META = {
  paye: { label: 'Payée', tone: 'primary' },
  attente_caisse: { label: 'Attente caisse', tone: 'warning' },
  attente_mm: { label: 'Attente Mobile Money', tone: 'warning' },
  en_preparation: { label: 'En préparation', tone: 'primary' },
  prete: { label: 'Prête', tone: 'success' },
  servie: { label: 'Servie', tone: 'neutral' },
  cloturee: { label: 'Clôturée', tone: 'neutral' },
  echec: { label: 'Échec', tone: 'danger' },
  annulee: { label: 'Annulée', tone: 'danger' },
};

const TONE_TEXT = {
  ink: 'text-ink',
  primary: 'text-primary',
  success: 'text-success',
  danger: 'text-danger',
};

function StatCard({ label, value, sub, tone = 'ink', icon }) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-wide text-muted">{label}</p>
        {icon && <span className="text-lg" aria-hidden="true">{icon}</span>}
      </div>
      <p className={`mt-1 text-2xl font-extrabold ${TONE_TEXT[tone] || TONE_TEXT.ink}`}>{value}</p>
      {sub && <p className="mt-0.5 text-[11px] text-muted">{sub}</p>}
    </Card>
  );
}

export default function DashboardPage() {
  const { token, restaurant } = useAuth();
  const currency = restaurant?.currency || 'XOF';
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);

  const load = useCallback(async () => {
    try {
      const summary = await api('/api/dashboard/summary');
      setData(summary);
      setError('');
    } catch (err) {
      setError(err.message || 'Impossible de charger le tableau de bord');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    if (!token) return undefined;
    const socket = io(SOCKET_URL, { auth: { token }, transports: ['websocket', 'polling'] });
    socket.on('connect', () => {
      setConnected(true);
      load();
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => setConnected(false));

    // Recharge les indicateurs à chaque changement de commande en temps réel.
    const refresh = () => load();
    socket.on('order:paid', refresh);
    socket.on('order:updated', refresh);
    socket.on('order:cash_pending', refresh);
    socket.on('order:ready', refresh);

    return () => {
      socket.disconnect();
    };
  }, [token, load]);

  const totalActive =
    (data?.kitchen.toPrepare || 0) +
    (data?.kitchen.inPreparation || 0) +
    (data?.kitchen.ready || 0);

  return (
    <StaffLayout
      title="Tableau de bord"
      subtitle="Activité du restaurant en temps réel"
      wide
      actions={
        <Badge tone={connected ? 'success' : 'warning'} className="hidden sm:inline-flex">
          {connected ? 'En direct' : 'Reconnexion'}
        </Badge>
      }
    >
      {error && (
        <p role="alert" className="mb-4 rounded-btn border border-danger/30 bg-danger/10 px-3 py-2 text-sm font-semibold text-danger">
          {error}
        </p>
      )}

      {loading ? (
        <Spinner label="Chargement du tableau de bord…" className="min-h-[50vh]" />
      ) : !data ? (
        <EmptyState icon="◇" title="Aucune donnée" text="Impossible de charger les indicateurs." />
      ) : (
        <>
          {/* Bandeau chiffre d'affaires du jour */}
          <section className="relative overflow-hidden rounded-card bg-primary p-6 text-on-primary shadow-soft sm:p-7">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] opacity-75">
              Chiffre d'affaires du jour
            </p>
            <p className="mt-2 font-display text-4xl font-bold leading-none sm:text-5xl">
              {formatPrice(data.today.revenue, currency)}
            </p>
            <div className="mt-4 flex flex-wrap gap-6 text-sm">
              <span>
                <span className="font-bold">{data.today.ordersCount}</span>{' '}
                <span className="opacity-80">commande(s) payée(s)</span>
              </span>
              <span>
                <span className="font-bold">{formatPrice(data.today.averageTicket, currency)}</span>{' '}
                <span className="opacity-80">panier moyen</span>
              </span>
            </div>
          </section>

          {/* Indicateurs de cuisine */}
          <h2 className="mt-6 mb-3 text-xs font-bold uppercase tracking-wide text-muted">
            En cuisine
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="À préparer" value={data.kitchen.toPrepare} tone="ink" icon="🕐" />
            <StatCard label="En préparation" value={data.kitchen.inPreparation} tone="primary" icon="👨‍🍳" />
            <StatCard label="Prêtes" value={data.kitchen.ready} tone="success" icon="✅" />
            <StatCard
              label="Servies (aujourd'hui)"
              value={data.kitchen.served}
              tone="ink"
              icon="🍽️"
              sub={`${totalActive} active(s)`}
            />
          </div>

          {/* Paiements + tables */}
          <h2 className="mt-6 mb-3 text-xs font-bold uppercase tracking-wide text-muted">
            Paiements & salle
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="En attente de paiement"
              value={data.pending.total}
              tone={data.pending.total > 0 ? 'primary' : 'ink'}
              icon="💳"
              sub={
                data.pending.total > 0
                  ? `${data.pending.cash} caisse · ${data.pending.mobileMoney} Mobile Money`
                  : 'Aucun paiement en attente'
              }
            />
            <StatCard
              label="Tables occupées"
              value={data.tables.occupied}
              tone={data.tables.occupied > 0 ? 'primary' : 'ink'}
              icon="🪑"
              sub={`${data.tables.free} libre(s) sur ${data.tables.total}`}
            />
            <StatCard
              label="Session de caisse"
              value={data.cashSession.open ? 'Ouverte' : 'Fermée'}
              tone={data.cashSession.open ? 'success' : 'ink'}
              icon="🔒"
              sub={
                data.cashSession.open
                  ? `Solde attendu ${formatPrice(data.cashSession.expected, currency)}`
                  : 'Aucune session ouverte'
              }
            />
          </div>

          {/* Dernières commandes + top produits */}
          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            <Card className="overflow-hidden">
              <div className="border-b border-line px-4 py-3">
                <h3 className="text-sm font-bold text-ink">Dernières commandes</h3>
              </div>
              {data.recentOrders.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted">Aucune commande pour l'instant.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {data.recentOrders.map((order) => {
                    const meta = STATUS_META[order.status] || { label: order.status, tone: 'neutral' };
                    return (
                      <li key={order.id} className="flex items-center justify-between gap-3 px-4 py-3">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-ink">
                            {order.number}
                            {order.tableNumber ? ` · Table ${order.tableNumber}` : ''}
                          </p>
                          <p className="text-[11px] text-muted">{formatDateTime(order.createdAt)}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2 text-right">
                          <span className="text-sm font-semibold text-ink">
                            {formatPrice(order.total, order.currency)}
                          </span>
                          <Badge tone={meta.tone}>{meta.label}</Badge>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            <Card className="overflow-hidden">
              <div className="border-b border-line px-4 py-3">
                <h3 className="text-sm font-bold text-ink">Top produits du jour</h3>
              </div>
              {data.topProducts.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted">Aucune vente aujourd'hui.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {data.topProducts.map((product, index) => (
                    <li key={product.product} className="flex items-center justify-between gap-3 px-4 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-bold text-on-secondary">
                          {index + 1}
                        </span>
                        <span className="truncate text-sm text-ink">{product.product}</span>
                      </div>
                      <span className="shrink-0 text-sm font-semibold text-muted">
                        {product.quantity}×
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
    </StaffLayout>
  );
}
