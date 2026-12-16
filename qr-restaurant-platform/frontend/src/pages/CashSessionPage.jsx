import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatPrice } from '../lib/format';
import { useAuth } from '../auth/AuthProvider';
import { useTranslation } from '../i18n/I18nProvider';
import StaffLayout from '../components/StaffLayout';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Select, Spinner } from '../components/ui';

const MOVEMENT_TYPES = [
  { value: 'entree', labelKey: 'cashSession.entry', tone: 'success' },
  { value: 'sortie', labelKey: 'cashSession.exit', tone: 'danger' },
];

export default function CashSessionPage() {
  const { token, restaurant } = useAuth();
  const { t } = useTranslation();
  const currency = restaurant?.currency || 'XOF';
  const [session, setSession] = useState(null);
  const [movements, setMovements] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openModal, setOpenModal] = useState(false);
  const [closeModal, setCloseModal] = useState(false);
  const [moveModal, setMoveModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');
  const [toast, setToast] = useState('');
  const [activeTab, setActiveTab] = useState('session');

  // Valeurs de formulaire (état plutôt que refs DOM)
  const [openingFloat, setOpeningFloat] = useState('');
  const [closingAmount, setClosingAmount] = useState('');
  const [moveType, setMoveType] = useState('entree');
  const [moveAmount, setMoveAmount] = useState('');
  const [moveReason, setMoveReason] = useState('');

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [sessionData, summaryData] = await Promise.all([
        api('/api/cash-sessions/current'),
        api('/api/cash-sessions/summary'),
      ]);
      setSession(sessionData || null);
      setSummary(summaryData || null);

      if (sessionData) {
        const moves = await api(`/api/cash-sessions/${sessionData.id}/movements`);
        setMovements(moves || []);
      } else {
        setMovements([]);
      }
    } catch (err) {
      setError(err.message || t('cashSession.loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    load();
    if (!token) return undefined;
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [token, load]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(''), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  const netMovement = movements.reduce(
    (sum, m) => sum + (m.type === 'entree' ? m.amount : -m.amount),
    0
  );
  const expectedClosing = (session?.openingFloat || 0) + netMovement;

  const openSession = async () => {
    setSubmitting(true);
    setModalError('');
    try {
      const created = await api('/api/cash-sessions', {
        method: 'POST',
        body: { opening_float: parseFloat(openingFloat) || 0, note: undefined },
      });
      setSession(created);
      setMovements([]);
      setOpenModal(false);
      setOpeningFloat('');
      setToast(
        `Session de caisse ouverte — fonds de départ ${formatPrice(
          parseFloat(openingFloat) || 0,
          currency
        )}.`
      );
      load();
    } catch (err) {
      setModalError(err.message || 'Ouverture de session impossible');
    } finally {
      setSubmitting(false);
    }
  };

  const closeSession = async () => {
    if (!session) return;
    setSubmitting(true);
    setModalError('');
    try {
      const result = await api(`/api/cash-sessions/${session.id}/close`, {
        method: 'POST',
        body: { closing_amount: parseFloat(closingAmount) || 0, note: undefined },
      });
      setSession(null);
      setMovements([]);
      setCloseModal(false);
      setClosingAmount('');
      const diff = result.providedClosing - result.expectedClosing;
      setToast(
        `Session clôturée : ${formatPrice(result.providedClosing, currency)} encaissés.${
          diff !== 0
            ? ` Écart de ${formatPrice(Math.abs(diff), currency)}${
                diff > 0 ? ' en plus' : ' en moins'
              }.`
            : ''
        }`
      );
      load();
    } catch (err) {
      setModalError(err.message || 'Clôture impossible');
    } finally {
      setSubmitting(false);
    }
  };

  const addMovement = async () => {
    if (!session) return;
    setSubmitting(true);
    setModalError('');
    try {
      const created = await api(`/api/cash-sessions/${session.id}/movements`, {
        method: 'POST',
        body: { type: moveType, amount: parseFloat(moveAmount) || 0, reason: moveReason.trim() || undefined },
      });
      setMovements((previous) => [created, ...previous]);
      setMoveModal(false);
      setMoveAmount('');
      setMoveReason('');
      setToast(
        `Mouvement enregistré : ${moveType === 'entree' ? '+' : '−'}${formatPrice(
          parseFloat(moveAmount) || 0,
          currency
        )}.`
      );
      load();
    } catch (err) {
      setModalError(err.message || 'Mouvement impossible');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <StaffLayout
      title={t('cashSession.title')}
      subtitle={t('cashSession.subtitle')}
      wide
      actions={
        <>
          {session ? (
            <Badge tone="success" className="hidden sm:inline-flex">
              {t('cashSession.sessionOpen')}
            </Badge>
          ) : (
            <Badge tone="warning" className="hidden sm:inline-flex">
              {t('cashSession.noSession')}
            </Badge>
          )}
        </>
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
          onClick={() => setActiveTab('session')}
          aria-pressed={activeTab === 'session'}
          className={`min-h-[44px] rounded-full border px-4 text-xs font-bold transition-colors ${
            activeTab === 'session'
              ? 'border-primary bg-primary text-on-primary'
              : 'border-line bg-surface text-ink hover:border-primary'
          }`}
        >
          {t('cashSession.session')}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('mouvements')}
          aria-pressed={activeTab === 'mouvements'}
          className={`min-h-[44px] rounded-full border px-4 text-xs font-bold transition-colors ${
            activeTab === 'mouvements'
              ? 'border-primary bg-primary text-on-primary'
              : 'border-line bg-surface text-ink hover:border-primary'
          }`}
        >
          {t('cashSession.movements')} ({movements.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('resume')}
          aria-pressed={activeTab === 'resume'}
          className={`min-h-[44px] rounded-full border px-4 text-xs font-bold transition-colors ${
            activeTab === 'resume'
              ? 'border-primary bg-primary text-on-primary'
              : 'border-line bg-surface text-ink hover:border-primary'
          }`}
        >
          {t('cashSession.summary')}
        </button>
      </div>

      {activeTab === 'session' && (
        <div className="grid gap-4 md:grid-cols-2">
          {session ? (
            <>
              <Card className="p-4">
                <p className="text-xs font-bold uppercase tracking-wide text-muted mb-2">
                  {t('cashSession.currentSession')}
                </p>
                <p className="text-sm text-muted">
                  {t('cashSession.openedAt')}{' '}
                  {new Date(session.openedAt).toLocaleString('fr-FR', {
                    weekday: 'short',
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </p>
                <p className="text-sm text-muted">{t('cashSession.by')} {session.openedByName || session.openedBy}</p>
                <p className="mt-2 text-sm font-semibold text-ink">
                  {t('cashSession.openingFloat')} : {formatPrice(session.openingFloat, currency)}
                </p>
                <p className="text-sm font-semibold text-ink">
                  {t('cashSession.netMovements')} : {formatPrice(netMovement, currency)}
                </p>
                <p className="text-sm font-bold text-ink">
                  {t('cashSession.expectedBalance')} : {formatPrice(expectedClosing, currency)}
                </p>
              </Card>
              <Card className="p-4">
                <p className="text-xs font-bold uppercase tracking-wide text-muted mb-2">
                  {t('cashSession.closeRegister')}
                </p>
                <p className="text-sm text-muted">
                  {t('cashSession.closeHint')}
                </p>
                <Button onClick={() => setCloseModal(true)} className="w-full">
                  {t('cashSession.closeButton')}
                </Button>
              </Card>
              <Card className="p-4">
                <p className="text-xs font-bold uppercase tracking-wide text-muted mb-2">
                  {t('cashSession.addMovement')}
                </p>
                <p className="text-sm text-muted">
                  {t('cashSession.addMovementHint')}
                </p>
                <Button variant="outline" onClick={() => setMoveModal(true)} className="w-full">
                  {t('cashSession.newMovement')}
                </Button>
              </Card>
            </>
          ) : (
            <Card className="p-8 text-center">
              <p className="text-lg font-semibold text-ink mb-2">
                {t('cashSession.noSession')}
              </p>
              <p className="text-sm text-muted mb-6">
                {t('cashSession.openHint')}
              </p>
              <Button onClick={() => setOpenModal(true)} className="w-full md:w-auto">
                {t('cashSession.openSession')}
              </Button>
            </Card>
          )}
        </div>
      )}

      {activeTab === 'mouvements' && (
        <div>
          {movements.length === 0 ? (
            <EmptyState
              icon="◇"
              title={t('cashSession.noMovements')}
              text={t('cashSession.noMovementsText')}
            />
          ) : (
            <Card className="overflow-hidden">
              <ul className="divide-y divide-line">
                {movements.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-ink">
                        {m.type === 'entree' ? t('cashSession.entryLabel') : t('cashSession.exitLabel')}
                      </p>
                      <p className="text-[11px] text-muted">
                        {new Date(m.createdAt).toLocaleString('fr-FR', {
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                        {m.reason ? ` · ${m.reason}` : ''}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className={`text-sm font-extrabold ${m.type === 'entree' ? 'text-success' : 'text-danger'}`}>
                        {m.type === 'entree' ? '+' : '−'}{formatPrice(m.amount, currency)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}

      {activeTab === 'resume' && summary && (
        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-muted mb-3">
            {t('cashSession.summaryTitle', { from: summary.from, to: summary.to })}
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-card border border-line bg-background p-3">
              <p className="text-xs text-muted">{t('cashSession.sessionsOpen')}</p>
              <p className="text-sm font-bold text-ink">{summary.sessions.open}</p>
            </div>
            <div className="rounded-card border border-line bg-background p-3">
              <p className="text-xs text-muted">{t('cashSession.sessionsClosed')}</p>
              <p className="text-sm font-bold text-ink">{summary.sessions.closed}</p>
            </div>
            <div className="rounded-card border border-line bg-background p-3">
              <p className="text-xs text-muted">{t('cashSession.totalOpening')}</p>
              <p className="text-sm font-bold text-ink">
                {formatPrice(summary.floats.totalOpening, currency)}
              </p>
            </div>
            <div className="rounded-card border border-line bg-background p-3">
              <p className="text-xs text-muted">{t('cashSession.totalClosing')}</p>
              <p className="text-sm font-bold text-ink">
                {formatPrice(summary.floats.totalClosing, currency)}
              </p>
            </div>
            <div className="rounded-card border border-line bg-background p-3">
              <p className="text-xs text-muted">{t('cashSession.entries')}</p>
              <p className="text-sm font-bold text-success">
                {formatPrice(summary.movements.entree, currency)}
              </p>
            </div>
            <div className="rounded-card border border-line bg-background p-3">
              <p className="text-xs text-muted">{t('cashSession.exits')}</p>
              <p className="text-sm font-bold text-danger">
                {formatPrice(summary.movements.sortie, currency)}
              </p>
            </div>
            <div className="rounded-card border border-line bg-background p-3">
              <p className="text-xs text-muted">{t('cashSession.net')}</p>
              <p className={`text-sm font-bold ${summary.movements.net >= 0 ? 'text-success' : 'text-danger'}`}>
                {summary.movements.net >= 0 ? '+' : ''}{formatPrice(
                  summary.movements.net,
                  currency
                )}
              </p>
            </div>
          </div>
        </Card>
      )}

      {activeTab === 'resume' && !summary && (
        <EmptyState
          icon="◇"
          title={t('cashSession.noData')}
          text={t('cashSession.noDataText')}
        />
      )}

      {/* Modal : ouvrir une session */}
      <Modal open={openModal} onClose={() => setOpenModal(false)} title={t('cashSession.openSession')}>
        <div className="space-y-4">
          <p className="text-sm text-muted">
            {t('cashSession.openFloatHint')}
          </p>
          <Field label={t('cashSession.openFloat')}>
            <Input
              type="number"
              step="0.01"
              min="0"
              placeholder="0,00"
              value={openingFloat}
              onChange={(event) => setOpeningFloat(event.target.value)}
            />
          </Field>
          {modalError && (
            <p role="alert" className="rounded-btn border border-danger/30 bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">
              {modalError}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => setOpenModal(false)} disabled={submitting}>
            {t('common.cancel')}
          </Button>
          <Button onClick={openSession} disabled={submitting || session !== null}>
            {submitting ? 'Ouverture…' : t('cashSession.openSession')}
          </Button>
        </div>
      </Modal>

      {/* Modal : clôturer une session */}
      <Modal
        open={closeModal}
        onClose={() => setCloseModal(false)}
        title={t('cashSession.closeButton')}
      >
        <div className="space-y-4">
          <p className="text-sm text-muted">
            {t('cashSession.expectedBalance')} :{' '}
            <span className="font-bold text-ink">{formatPrice(expectedClosing, currency)}</span>.
          </p>
          <p className="text-sm text-muted">{t('cashSession.closeHint')}</p>
          <Field label={t('cashSession.closeAmount')}>
            <Input
              type="number"
              step="0.01"
              min="0"
              placeholder="0,00"
              value={closingAmount}
              onChange={(event) => setClosingAmount(event.target.value)}
            />
          </Field>
          {modalError && (
            <p role="alert" className="rounded-btn border border-danger/30 bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">
              {modalError}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => setCloseModal(false)} disabled={submitting}>
            {t('common.cancel')}
          </Button>
          <Button onClick={closeSession} disabled={submitting || !session}>
            {submitting ? 'Clôture…' : t('cashSession.closeButton')}
          </Button>
        </div>
      </Modal>

      {/* Modal : ajouter un mouvement */}
      <Modal
        open={moveModal}
        onClose={() => setMoveModal(false)}
        title={t('cashSession.addMovement')}
      >
        <div className="space-y-4">
          <Field label={t('cashSession.type')}>
            <Select value={moveType} onChange={(event) => setMoveType(event.target.value)}>
              {MOVEMENT_TYPES.map((item) => (
                <option key={item.value} value={item.value}>
                  {t(item.labelKey)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('cashSession.amount')}>
            <Input
              type="number"
              step="0.01"
              min="0"
              placeholder="0,00"
              value={moveAmount}
              onChange={(event) => setMoveAmount(event.target.value)}
            />
          </Field>
          <Field label={t('cashSession.reason')} hint={t('cashSession.reasonHint')}>
            <Input
              value={moveReason}
              onChange={(event) => setMoveReason(event.target.value)}
              maxLength={255}
              placeholder="Motif du mouvement"
            />
          </Field>
          {modalError && (
            <p role="alert" className="rounded-btn border border-danger/30 bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">
              {modalError}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => setMoveModal(false)} disabled={submitting}>
            {t('common.cancel')}
          </Button>
          <Button onClick={addMovement} disabled={submitting || !session}>
            {submitting ? t('common.saving') : t('common.save')}
          </Button>
        </div>
      </Modal>
    </StaffLayout>
  );
}
