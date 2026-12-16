import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { api } from '../lib/api';
import { SOCKET_URL } from '../lib/config';
import { useAuth } from '../auth/AuthProvider';
import { useTranslation } from '../i18n/I18nProvider';
import { formatTime } from '../lib/format';
import StaffLayout from '../components/StaffLayout';
import { Badge, Button, Card, EmptyState, Spinner } from '../components/ui';

const ACTIVE_STATUSES = ['paye', 'en_preparation', 'prete'];

const TRANSITIONS = {
  manager: {
    paye: ['en_preparation'],
    en_preparation: ['prete'],
    prete: ['servie'],
  },
  cook: {
    paye: ['en_preparation'],
    en_preparation: ['prete'],
  },
  server: {
    prete: ['servie'],
  },
};

const ACTION_LABELS = {
  en_preparation: 'kitchen.startPrep',
  prete: 'kitchen.markReady',
  servie: 'kitchen.markServed',
};

const COLUMNS = [
  { status: 'paye', titleKey: 'kitchen.columns.paye.title', descriptionKey: 'kitchen.columns.paye.description' },
  { status: 'en_preparation', titleKey: 'kitchen.columns.en_preparation.title', descriptionKey: 'kitchen.columns.en_preparation.description' },
  { status: 'prete', titleKey: 'kitchen.columns.prete.title', descriptionKey: 'kitchen.columns.prete.description' },
];

export default function KitchenScreen() {
  const { token, user } = useAuth();
  const { t } = useTranslation();
  const [orders, setOrders] = useState([]);
  const [recent, setRecent] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => {
    try {
      return localStorage.getItem('ndop_kitchen_sound') !== 'off';
    } catch {
      return true;
    }
  });
  const [highlightId, setHighlightId] = useState(null);
  const [updating, setUpdating] = useState({});
  const [actionError, setActionError] = useState('');
  const audioRef = useRef(null);
  const highlightTimer = useRef(null);
  const soundRef = useRef(soundEnabled);

  useEffect(() => {
    soundRef.current = soundEnabled;
    try {
      localStorage.setItem('ndop_kitchen_sound', soundEnabled ? 'on' : 'off');
    } catch {
      /* ignore */
    }
  }, [soundEnabled]);

  const playChime = useCallback(() => {
    if (!soundRef.current) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      if (!audioRef.current) audioRef.current = new Ctx();
      const ctx = audioRef.current;
      if (ctx.state === 'suspended') ctx.resume().catch(() => undefined);
      const tone = (freq, start, duration) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const t = ctx.currentTime + start;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + duration + 0.03);
      };
      tone(880, 0, 0.16);
      tone(1175, 0.18, 0.22);
    } catch {
      /* audio indisponible */
    }
  }, []);

  const fetchOrders = useCallback(async () => {
    try {
      const data = await api('/api/orders?active=true');
      setOrders(data);
      setError('');
    } catch (err) {
      setError(err.message || t('kitchen.loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  const mergeOrder = useCallback((incoming) => {
    if (!incoming) return;
    const isActive = ACTIVE_STATUSES.includes(incoming.status);
    setOrders((previous) => {
      const exists = previous.some((order) => order.id === incoming.id);
      if (isActive) {
        return exists
          ? previous.map((order) => (order.id === incoming.id ? incoming : order))
          : [incoming, ...previous];
      }
      return previous.filter((order) => order.id !== incoming.id);
    });
    if (!isActive) {
      setRecent((previous) =>
        [incoming, ...previous.filter((order) => order.id !== incoming.id)].slice(0, 6)
      );
    }
  }, []);

  useEffect(() => {
    fetchOrders();
    if (!token) return undefined;
    const socket = io(SOCKET_URL, {
      auth: { token },
      transports: ['websocket', 'polling'],
    });
    socket.on('connect', () => {
      setConnected(true);
      fetchOrders();
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => setConnected(false));
    socket.on('order:paid', (order) => {
      mergeOrder(order);
      playChime();
      if (highlightTimer.current) clearTimeout(highlightTimer.current);
      setHighlightId(order.id);
      highlightTimer.current = setTimeout(() => setHighlightId(null), 4000);
    });
    socket.on('order:updated', (payload) => {
      mergeOrder(payload?.order || payload);
    });
    socket.on('order:ready', (order) => {
      mergeOrder(order);
    });
    return () => {
      socket.disconnect();
      if (highlightTimer.current) clearTimeout(highlightTimer.current);
    };
  }, [token, fetchOrders, mergeOrder, playChime]);

  useEffect(() => {
    const timer = setInterval(() => {
      setOrders((previous) => previous.map((order) => ({ ...order })));
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  const updateStatus = async (orderId, status) => {
    setUpdating((previous) => ({ ...previous, [orderId]: true }));
    setActionError('');
    try {
      const updated = await api(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        body: { status },
      });
      mergeOrder(updated);
    } catch (err) {
      setActionError(err.message || t('common.updateError'));
    } finally {
      setUpdating((previous) => {
        const next = { ...previous };
        delete next[orderId];
        return next;
      });
    }
  };

  const allowedFor = (order) => (TRANSITIONS[user.role]?.[order.status] || []).filter(
    (status) => !(user.role === 'server' && status === 'servie' && order.status !== 'prete')
  );

  const elapsedMinutes = (order) => {
    const date = new Date(order.paidAt || order.createdAt).getTime();
    if (Number.isNaN(date)) return 0;
    return Math.max(0, Math.floor((Date.now() - date) / 60000));
  };

  return (
    <StaffLayout
      title={t('kitchen.title')}
      subtitle={connected ? t('kitchen.subtitleConnected') : t('kitchen.subtitleConnecting')}
      wide
      actions={
        <div className="flex items-center gap-2">
          <Badge tone={connected ? 'success' : 'warning'} className="hidden sm:inline-flex">
            {connected ? t('common.online') : t('common.reconnecting')}
          </Badge>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setSoundEnabled((value) => !value);
              if (!soundEnabled) playChime();
            }}
            aria-pressed={soundEnabled}
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${soundEnabled ? 'bg-success' : 'bg-muted'}`}
            />
            {t('kitchen.sound')} {soundEnabled ? t('kitchen.soundOn') : t('kitchen.soundOff')}
          </Button>
        </div>
      }
    >
      {error && (
        <p role="alert" className="mb-4 rounded-btn border border-danger/30 bg-danger/10 px-3 py-2 text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      {actionError && (
        <p role="alert" className="mb-4 rounded-btn border border-danger/30 bg-danger/10 px-3 py-2 text-sm font-semibold text-danger">
          {actionError}
        </p>
      )}

      {loading && orders.length === 0 ? (
        <Spinner label={t('kitchen.loadingOrders')} className="min-h-[40vh]" />
      ) : orders.length === 0 ? (
        <EmptyState
          icon="◇"
          title={t('kitchen.noOrders')}
          text={t('kitchen.noOrdersText')}
        />
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        {COLUMNS.map((column) => {
          const columnOrders = orders
            .filter((order) => order.status === column.status)
            .sort((a, b) => new Date(a.paidAt || a.createdAt) - new Date(b.paidAt || b.createdAt));
          return (
            <section key={column.status} className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 px-1">
                <div>
                  <h2 className="font-display text-xl font-bold text-ink">{t(column.titleKey)}</h2>
                  <p className="text-[11px] text-muted">{t(column.descriptionKey)}</p>
                </div>
                <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-bold text-on-secondary">
                  {columnOrders.length}
                </span>
              </div>

              {columnOrders.length === 0 ? (
                <div className="rounded-card border border-dashed border-line bg-surface/60 px-4 py-8 text-center text-xs text-muted">
                  {t('kitchen.noOrdersColumn')}
                </div>
              ) : (
                columnOrders.map((order) => {
                  const minutes = elapsedMinutes(order);
                  const late = minutes >= 15 && order.status !== 'prete';
                  const highlighted = highlightId === order.id;
                  const actions = allowedFor(order);
                  return (
                    <article
                      key={order.id}
                      className={`rounded-card border bg-surface p-4 shadow-soft transition-all ${
                        highlighted ? 'ring-2 ring-primary ring-offset-2 ring-offset-background' : ''
                      } ${late ? 'border-danger/50' : 'border-line'}`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-display text-lg font-bold leading-tight text-ink">
                            {order.number}
                          </p>
                          <p className="mt-0.5 text-xs font-semibold text-muted">
                            {t('common.table')} {order.tableNumber ?? '—'}
                            {order.paidAt ? ` · ${t('kitchen.paidAt')} ${formatTime(order.paidAt)}` : ''}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className={`text-sm font-extrabold ${late ? 'text-danger' : 'text-ink'}`}>
                            {minutes} min
                          </p>
                          {late && (
                            <p className="text-[10px] font-bold uppercase tracking-wide text-danger">
                              {t('kitchen.late')}
                            </p>
                          )}
                        </div>
                      </div>

                      <ul className="mt-3 space-y-2 border-t border-line pt-3">
                        {order.items.map((item) => (
                          <li key={item.id} className="text-sm">
                            <div className="flex items-start gap-2">
                              <span className="mt-0.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-secondary px-1.5 text-[11px] font-extrabold text-on-secondary">
                                {item.quantity}×
                              </span>
                              <div className="min-w-0">
                                <p className="font-bold leading-snug text-ink">{item.productName}</p>
                                {item.options?.length > 0 && (
                                  <p className="text-[11px] text-muted">
                                    {item.options.map((option) => option.name).join(' · ')}
                                  </p>
                                )}
                                {item.notes && (
                                  <p className="mt-0.5 rounded bg-secondary/60 px-2 py-1 text-[11px] font-medium italic text-on-secondary">
                                    {item.notes}
                                  </p>
                                )}
                              </div>
                            </div>
                          </li>
                        ))}
                      </ul>

                      {order.notes && (
                        <p className="mt-3 rounded-btn border border-line bg-background px-3 py-2 text-xs text-ink">
                          {t('kitchen.orderNote')} : {order.notes}
                        </p>
                      )}

                      {actions.length > 0 ? (
                        <div className="mt-4 flex flex-wrap gap-2">
                          {actions.map((status, index) => (
                            <Button
                              key={status}
                              size="sm"
                              variant={index === 0 ? 'primary' : 'secondary'}
                              disabled={Boolean(updating[order.id])}
                              onClick={() => updateStatus(order.id, status)}
                              className="flex-1"
                            >
                              {updating[order.id] ? t('kitchen.updating') : t(ACTION_LABELS[status])}
                            </Button>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-4 text-[11px] font-medium text-muted">
                          {order.status === 'prete'
                            ? t('kitchen.readyNote')
                            : t('kitchen.waitingNote')}
                        </p>
                      )}
                    </article>
                  );
                })
              )}
            </section>
          );
        })}
      </div>

      {recent.length > 0 && (
        <Card className="mt-6 p-4">
          <h3 className="text-sm font-bold text-ink">{t('kitchen.recentFinished')}</h3>
          <ul className="mt-2 divide-y divide-line">
            {recent.map((order) => (
              <li key={order.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                <span className="font-bold text-ink">
                  {order.number} · {t('common.table')} {order.tableNumber ?? '—'}
                </span>
                <Badge tone={order.status === 'annulee' ? 'danger' : 'neutral'}>
                  {order.status}
                </Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </StaffLayout>
  );
}
