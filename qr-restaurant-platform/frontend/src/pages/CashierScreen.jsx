import { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { api } from '../lib/api';
import { SOCKET_URL } from '../lib/config';
import { useAuth } from '../auth/AuthProvider';
import { formatDateTime, formatPrice } from '../lib/format';
import StaffLayout from '../components/StaffLayout';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Select, Spinner } from '../components/ui';

const CASH_METHODS = [
  { value: 'especes', label: 'Espèces' },
  { value: 'mobile_money_manuel', label: 'Mobile Money (encaissé manuellement)' },
  { value: 'carte', label: 'Carte bancaire' },
  { value: 'autre', label: 'Autre' },
];

const METHOD_LABELS = Object.fromEntries(CASH_METHODS.map((item) => [item.value, item.label]));

export default function CashierScreen() {
  const { token, restaurant } = useAuth();
  const currency = restaurant?.currency || 'XOF';
  const [orders, setOrders] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('pending');
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');
  const [activeOrder, setActiveOrder] = useState(null);
  const [method, setMethod] = useState('especes');
  const [reference, setReference] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');
  const [toast, setToast] = useState('');

  const fetchPending = useCallback(async () => {
    try {
      const data = await api('/api/cashier/pending');
      setOrders(data);
      setError('');
    } catch (err) {
      setError(err.message || 'Impossible de charger les paiements en attente');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchHistory = useCallback(async () => {
    try {
      const data = await api('/api/cashier/history');
      setHistory(data);
    } catch {
      /* l'historique est secondaire */
    }
  }, []);

  useEffect(() => {
    fetchPending();
    fetchHistory();
    if (!token) return undefined;
    const socket = io(SOCKET_URL, { auth: { token }, transports: ['websocket', 'polling'] });
    socket.on('connect', () => {
      setConnected(true);
      fetchPending();
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => setConnected(false));
    socket.on('order:cash_pending', (order) => {
      setOrders((previous) =>
        previous.some((item) => item.id === order.id)
          ? previous.map((item) => (item.id === order.id ? order : item))
          : [order, ...previous]
      );
    });
    socket.on('order:updated', (payload) => {
      const order = payload?.order || payload;
      if (!order) return;
      setOrders((previous) => {
        if (order.status === 'attente_caisse') {
          return previous.some((item) => item.id === order.id)
            ? previous.map((item) => (item.id === order.id ? order : item))
            : [order, ...previous];
        }
        return previous.filter((item) => item.id !== order.id);
      });
    });
    socket.on('order:paid', (order) => {
      setOrders((previous) => previous.filter((item) => item.id !== order.id));
      fetchHistory();
    });
    return () => socket.disconnect();
  }, [token, fetchPending, fetchHistory]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(''), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  const openConfirm = (order) => {
    setActiveOrder(order);
    setMethod('especes');
    setReference('');
    setModalError('');
  };

  const confirm = async () => {
    if (!activeOrder) return;
    setSubmitting(true);
    setModalError('');
    try {
      const confirmed = await api(`/api/cashier/orders/${activeOrder.id}/confirm`, {
        method: 'POST',
        body: { method, reference: reference.trim() || undefined },
      });
      setOrders((previous) => previous.filter((order) => order.id !== activeOrder.id));
      setActiveOrder(null);
      setToast(
        `Paiement confirmé pour ${confirmed.number} (${formatPrice(confirmed.total, confirmed.currency)}). La commande est envoyée en cuisine.`
      );
      fetchHistory();
    } catch (err) {
      setModalError(err.message || 'Confirmation impossible');
      fetchPending();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <StaffLayout
      title="Caisse"
      subtitle="Encaissements à confirmer après paiement réel"
      wide
      actions={
        <Badge tone={connected ? 'success' : 'warning'} className="hidden sm:inline-flex">
          {connected ? 'En ligne' : 'Reconnexion'}
        </Badge>
      }
    >
      {toast && (
        <div
          role="status"
          className="mb-4 rounded-card border border-success/30 bg-success/10 px-4 py-3 text-sm font-semibold text-success"
        >
          {toast}
        </div>
      )}
      {error && (
        <p role="alert" className="mb-4 rounded-btn border border-danger/30 bg-danger/10 px-3 py-2 text-sm font-semibold text-danger">
          {error}
        </p>
      )}

      <div className="mb-4 flex gap-2">
        <button
          type="button"
          onClick={() => setTab('pending')}
          aria-pressed={tab === 'pending'}
          className={`min-h-[44px] rounded-full border px-4 text-xs font-bold transition-colors ${
            tab === 'pending'
              ? 'border-primary bg-primary text-on-primary'
              : 'border-line bg-surface text-ink hover:border-primary'
          }`}
        >
          À encaisser ({orders.length})
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('history');
            fetchHistory();
          }}
          aria-pressed={tab === 'history'}
          className={`min-h-[44px] rounded-full border px-4 text-xs font-bold transition-colors ${
            tab === 'history'
              ? 'border-primary bg-primary text-on-primary'
              : 'border-line bg-surface text-ink hover:border-primary'
          }`}
        >
          Historique
        </button>
      </div>

      {tab === 'pending' ? (
        loading && orders.length === 0 ? (
          <Spinner label="Chargement des paiements…" className="min-h-[40vh]" />
        ) : orders.length === 0 ? (
          <EmptyState
            icon="◇"
            title="Aucun paiement en attente"
            text="Les commandes choisissant le paiement à la caisse apparaissent ici après leur enregistrement par le client."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {orders.map((order) => (
              <Card key={order.id} className="flex flex-col p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-display text-xl font-bold leading-tight text-ink">
                      {order.number}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      Table {order.tableNumber ?? '—'} · {formatDateTime(order.createdAt)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted">À encaisser</p>
                    <p className="text-xl font-extrabold text-ink">
                      {formatPrice(order.total, order.currency)}
                    </p>
                  </div>
                </div>
                <ul className="mt-3 flex-1 space-y-1.5 border-t border-line pt-3 text-sm">
                  {order.items.map((item) => (
                    <li key={item.id} className="flex items-start gap-2">
                      <span className="font-bold text-ink">{item.quantity}×</span>
                      <span className="min-w-0 flex-1 text-ink">
                        {item.productName}
                        {item.options?.length > 0 && (
                          <span className="block text-[11px] text-muted">
                            {item.options.map((option) => option.name).join(' · ')}
                          </span>
                        )}
                        {item.notes && (
                          <span className="block text-[11px] italic text-muted">Note : {item.notes}</span>
                        )}
                      </span>
                      <span className="shrink-0 text-xs font-semibold text-muted">
                        {formatPrice(item.lineTotal, order.currency)}
                      </span>
                    </li>
                  ))}
                </ul>
                <Button className="mt-4 w-full" onClick={() => openConfirm(order)}>
                  Encaisser {formatPrice(order.total, order.currency)}
                </Button>
              </Card>
            ))}
          </div>
        )
      ) : history.length === 0 ? (
        <EmptyState
          icon="◇"
          title="Aucun encaissement enregistré"
          text="Les paiements confirmés à la caisse apparaîtront ici."
        />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {history.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-ink">
                    {entry.orderNumber} · Table {entry.tableNumber ?? '—'}
                  </p>
                  <p className="text-[11px] text-muted">
                    {formatDateTime(entry.confirmedAt)} · {METHOD_LABELS[entry.cashMethod] || entry.cashMethod}
                    {entry.reference ? ` · Réf. ${entry.reference}` : ''}
                    {entry.cashierName ? ` · ${entry.cashierName}` : ''}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-extrabold text-ink">
                    {formatPrice(entry.amount, currency)}
                  </p>
                  <Badge tone="success">Confirmé</Badge>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Modal
        open={Boolean(activeOrder)}
        onClose={() => setActiveOrder(null)}
        title="Confirmer l’encaissement"
        footer={
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setActiveOrder(null)} disabled={submitting}>
              Annuler
            </Button>
            <Button onClick={confirm} disabled={submitting}>
              {submitting ? 'Confirmation…' : 'Confirmer le paiement'}
            </Button>
          </div>
        }
      >
        {activeOrder && (
          <div className="space-y-4">
            <div className="rounded-card border border-line bg-background p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-muted">Commande</p>
                  <p className="font-display text-xl font-bold text-ink">{activeOrder.number}</p>
                  <p className="text-xs text-muted">Table {activeOrder.tableNumber ?? '—'}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted">Montant à encaisser</p>
                  <p className="text-2xl font-extrabold text-ink">
                    {formatPrice(activeOrder.total, activeOrder.currency)}
                  </p>
                </div>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-muted">
              Confirmez uniquement après avoir réellement encaissé le montant. La confirmation
              enregistre votre identité, la date et le moyen d’encaissement, puis envoie la
              commande en cuisine une seule fois.
            </p>
            <Field label="Moyen d’encaissement">
              <Select value={method} onChange={(event) => setMethod(event.target.value)}>
                {CASH_METHODS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Référence (facultatif)" hint="Numéro de reçu, transaction ou note de caisse.">
              <Input
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                maxLength={100}
                placeholder="Ex : REC-2026-001"
              />
            </Field>
            {modalError && (
              <p role="alert" className="rounded-btn border border-danger/30 bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">
                {modalError}
              </p>
            )}
          </div>
        )}
      </Modal>
    </StaffLayout>
  );
}
