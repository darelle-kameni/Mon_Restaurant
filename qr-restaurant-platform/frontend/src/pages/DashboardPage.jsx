import { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { api } from '../lib/api';
import { SOCKET_URL } from '../lib/config';
import { useAuth } from '../auth/AuthProvider';
import { formatDateTime, formatPrice } from '../lib/format';
import { useTranslation } from '../i18n/I18nProvider';
import StaffLayout from '../components/StaffLayout';
import { Badge, Card, EmptyState, Spinner } from '../components/ui';

const STATUS_TONES = {
  paye: 'primary',
  attente_caisse: 'warning',
  attente_mm: 'warning',
  en_preparation: 'primary',
  prete: 'success',
  servie: 'neutral',
  cloturee: 'neutral',
  echec: 'danger',
  annulee: 'danger',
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
  const { t } = useTranslation();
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
      setError(err.message || t('dashboard.loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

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
      title={t('dashboard.title')}
      subtitle={t('dashboard.subtitle')}
      wide
      actions={
        <Badge tone={connected ? 'success' : 'warning'} className="hidden sm:inline-flex">
          {connected ? t('common.online') : t('common.reconnecting')}
        </Badge>
      }
    >
      {error && (
        <p role="alert" className="mb-4 rounded-btn border border-danger/30 bg-danger/10 px-3 py-2 text-sm font-semibold text-danger">
          {error}
        </p>
      )}

      {loading ? (
        <Spinner label={t('common.loading')} className="min-h-[50vh]" />
      ) : !data ? (
        <EmptyState icon="◇" title={t('dashboard.noData')} text={t('dashboard.noDataText')} />
      ) : (
        <>
          {/* Bandeau chiffre d'affaires du jour */}
          <section className="relative overflow-hidden rounded-card bg-primary p-6 text-on-primary shadow-soft sm:p-7">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] opacity-75">
              {t('dashboard.revenueLabel')}
            </p>
            <p className="mt-2 font-display text-4xl font-bold leading-none sm:text-5xl">
              {formatPrice(data.today.revenue, currency)}
            </p>
            <div className="mt-4 flex flex-wrap gap-6 text-sm">
              <span>
                <span className="font-bold">{data.today.ordersCount}</span>{' '}
                <span className="opacity-80">{t('dashboard.ordersPaid')}</span>
              </span>
              <span>
                <span className="font-bold">{formatPrice(data.today.averageTicket, currency)}</span>{' '}
                <span className="opacity-80">{t('dashboard.averageTicket')}</span>
              </span>
            </div>
          </section>

          {/* Indicateurs de cuisine */}
          <h2 className="mt-6 mb-3 text-xs font-bold uppercase tracking-wide text-muted">
            {t('dashboard.kitchenSection')}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label={t('dashboard.toPrepare')} value={data.kitchen.toPrepare} tone="ink" icon="🕐" />
            <StatCard label={t('dashboard.inPreparation')} value={data.kitchen.inPreparation} tone="primary" icon="👨‍🍳" />
            <StatCard label={t('dashboard.ready')} value={data.kitchen.ready} tone="success" icon="✅" />
            <StatCard
              label={t('dashboard.servedToday')}
              value={data.kitchen.served}
              tone="ink"
              icon="🍽️"
              sub={`${totalActive} ${t('dashboard.active')}`}
            />
          </div>

          {/* Paiements + tables */}
          <h2 className="mt-6 mb-3 text-xs font-bold uppercase tracking-wide text-muted">
            {t('dashboard.paymentsSection')}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label={t('dashboard.pendingPayment')}
              value={data.pending.total}
              tone={data.pending.total > 0 ? 'primary' : 'ink'}
              icon="💳"
              sub={
                data.pending.total > 0
                  ? t('dashboard.pendingDetail', {
                      cash: data.pending.cash,
                      mobileMoney: data.pending.mobileMoney,
                    })
                  : t('dashboard.noPending')
              }
            />
            <StatCard
              label={t('dashboard.occupiedTables')}
              value={data.tables.occupied}
              tone={data.tables.occupied > 0 ? 'primary' : 'ink'}
              icon="🪑"
              sub={t('dashboard.tablesDetail', {
                free: data.tables.free,
                total: data.tables.total,
              })}
            />
            <StatCard
              label={t('dashboard.cashSession')}
              value={data.cashSession.open ? t('dashboard.cashSessionOpen') : t('dashboard.cashSessionClosed')}
              tone={data.cashSession.open ? 'success' : 'ink'}
              icon="🔒"
              sub={
                data.cashSession.open
                  ? t('dashboard.cashSessionExpected', {
                      amount: formatPrice(data.cashSession.expected, currency),
                    })
                  : t('dashboard.cashSessionNone')
              }
            />
          </div>

          {/* Dernières commandes + top produits */}
          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            <Card className="overflow-hidden">
              <div className="border-b border-line px-4 py-3">
                <h3 className="text-sm font-bold text-ink">{t('dashboard.recentOrders')}</h3>
              </div>
              {data.recentOrders.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted">{t('dashboard.noOrders')}</p>
              ) : (
                <ul className="divide-y divide-line">
                  {data.recentOrders.map((order) => {
                    const tone = STATUS_TONES[order.status] || 'neutral';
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
                          <Badge tone={tone}>{t(`dashboard.status.${order.status}`)}</Badge>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            <Card className="overflow-hidden">
              <div className="border-b border-line px-4 py-3">
                <h3 className="text-sm font-bold text-ink">{t('dashboard.topProducts')}</h3>
              </div>
              {data.topProducts.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted">{t('dashboard.noSales')}</p>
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
