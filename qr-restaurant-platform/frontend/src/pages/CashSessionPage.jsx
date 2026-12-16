import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatPrice } from '../lib/format';
import { useAuth } from '../auth/AuthProvider';
import StaffLayout from '../components/StaffLayout';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Select, Spinner } from '../components/ui';

const MOVEMENT_TYPES = [
  { value: 'entree', label: 'Entrée d’espèces', tone: 'success' },
  { value: 'sortie', label: 'Sortie d’espèces', tone: 'danger' },
];

export default function CashSessionPage() {
  const { token, restaurant } = useAuth();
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
      setError(err.message || 'Impossible de charger la caisse');
    } finally {
      setLoading(false);
    }
  }, []);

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
      title="Session de caisse"
      subtitle="Ouverture, clôture et mouvements du fonds de caisse"
      wide
      actions={
        <>
          {session ? (
            <Badge tone="success" className="hidden sm:inline-flex">
              Session ouverte
            </Badge>
          ) : (
            <Badge tone="warning" className="hidden sm:inline-flex">
              Aucune session ouverte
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
          Session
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
          Mouvements ({movements.length})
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
          Résumé
        </button>
      </div>

      {activeTab === 'session' && (
        <div className="grid gap-4 md:grid-cols-2">
          {session ? (
            <>
              <Card className="p-4">
                <p className="text-xs font-bold uppercase tracking-wide text-muted mb-2">
                  Session en cours
                </p>
                <p className="text-sm text-muted">
                  Ouverte le{' '}
                  {new Date(session.openedAt).toLocaleString('fr-FR', {
                    weekday: 'short',
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </p>
                <p className="text-sm text-muted">Par {session.openedByName || session.openedBy}</p>
                <p className="mt-2 text-sm font-semibold text-ink">
                  Fonds de départ : {formatPrice(session.openingFloat, currency)}
                </p>
                <p className="text-sm font-semibold text-ink">
                  Mouvements nets : {formatPrice(netMovement, currency)}
                </p>
                <p className="text-sm font-bold text-ink">
                  Solde attendu : {formatPrice(expectedClosing, currency)}
                </p>
              </Card>
              <Card className="p-4">
                <p className="text-xs font-bold uppercase tracking-wide text-muted mb-2">
                  Clôturer la caisse
                </p>
                <p className="text-sm text-muted">
                  Entrez le montant réellement compté en caisse.
                </p>
                <Button onClick={() => setCloseModal(true)} className="w-full">
                  Clôturer la session
                </Button>
              </Card>
              <Card className="p-4">
                <p className="text-xs font-bold uppercase tracking-wide text-muted mb-2">
                  Ajouter un mouvement
                </p>
                <p className="text-sm text-muted">
                  Entrée ou sortie d’espèces hors encaissement client.
                </p>
                <Button variant="outline" onClick={() => setMoveModal(true)} className="w-full">
                  Nouveau mouvement
                </Button>
              </Card>
            </>
          ) : (
            <Card className="p-8 text-center">
              <p className="text-lg font-semibold text-ink mb-2">
                Aucune session de caisse ouverte
              </p>
              <p className="text-sm text-muted mb-6">
                Ouvrez une session pour commencer à suivre les mouvements de caisse.
              </p>
              <Button onClick={() => setOpenModal(true)} className="w-full md:w-auto">
                Ouvrir une session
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
              title="Aucun mouvement"
              text="Les entrées et sorties de caisse apparaîtront ici."
            />
          ) : (
            <Card className="overflow-hidden">
              <ul className="divide-y divide-line">
                {movements.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-ink">
                        {m.type === 'entree' ? 'Entrée' : 'Sortie'}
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
            Résumé de caisse — {summary.from} → {summary.to}
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-card border border-line bg-background p-3">
              <p className="text-xs text-muted">Sessions ouvertes</p>
              <p className="text-sm font-bold text-ink">{summary.sessions.open}</p>
            </div>
            <div className="rounded-card border border-line bg-background p-3">
              <p className="text-xs text-muted">Sessions clôturées</p>
              <p className="text-sm font-bold text-ink">{summary.sessions.closed}</p>
            </div>
            <div className="rounded-card border border-line bg-background p-3">
              <p className="text-xs text-muted">Fonds de départ total</p>
              <p className="text-sm font-bold text-ink">
                {formatPrice(summary.floats.totalOpening, currency)}
              </p>
            </div>
            <div className="rounded-card border border-line bg-background p-3">
              <p className="text-xs text-muted">Fonds de clôture total</p>
              <p className="text-sm font-bold text-ink">
                {formatPrice(summary.floats.totalClosing, currency)}
              </p>
            </div>
            <div className="rounded-card border border-line bg-background p-3">
              <p className="text-xs text-muted">Entrées</p>
              <p className="text-sm font-bold text-success">
                {formatPrice(summary.movements.entree, currency)}
              </p>
            </div>
            <div className="rounded-card border border-line bg-background p-3">
              <p className="text-xs text-muted">Sorties</p>
              <p className="text-sm font-bold text-danger">
                {formatPrice(summary.movements.sortie, currency)}
              </p>
            </div>
            <div className="rounded-card border border-line bg-background p-3">
              <p className="text-xs text-muted">Mouvement net</p>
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
          title="Aucune donnée"
          text="Aucune session de caisse sur cette période."
        />
      )}

      {/* Modal : ouvrir une session */}
      <Modal open={openModal} onClose={() => setOpenModal(false)} title="Ouvrir une session de caisse">
        <div className="space-y-4">
          <p className="text-sm text-muted">
            Le fonds de départ est le montant disponible en caisse avant le premier encaissement.
          </p>
          <Field label="Fonds de départ (ouverture)">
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
            Annuler
          </Button>
          <Button onClick={openSession} disabled={submitting || session !== null}>
            {submitting ? 'Ouverture…' : 'Ouvrir la session'}
          </Button>
        </div>
      </Modal>

      {/* Modal : clôturer une session */}
      <Modal
        open={closeModal}
        onClose={() => setCloseModal(false)}
        title="Clôturer la session de caisse"
      >
        <div className="space-y-4">
          <p className="text-sm text-muted">
            Solde attendu en caisse :{' '}
            <span className="font-bold text-ink">{formatPrice(expectedClosing, currency)}</span>.
          </p>
          <p className="text-sm text-muted">Entrez le montant réellement compté.</p>
          <Field label="Montant compté (clôture)">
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
            Annuler
          </Button>
          <Button onClick={closeSession} disabled={submitting || !session}>
            {submitting ? 'Clôture…' : 'Clôturer la session'}
          </Button>
        </div>
      </Modal>

      {/* Modal : ajouter un mouvement */}
      <Modal
        open={moveModal}
        onClose={() => setMoveModal(false)}
        title="Ajouter un mouvement de caisse"
      >
        <div className="space-y-4">
          <Field label="Type">
            <Select value={moveType} onChange={(event) => setMoveType(event.target.value)}>
              {MOVEMENT_TYPES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Montant">
            <Input
              type="number"
              step="0.01"
              min="0"
              placeholder="0,00"
              value={moveAmount}
              onChange={(event) => setMoveAmount(event.target.value)}
            />
          </Field>
          <Field label="Motif (facultatif)" hint="Ex : monnaie, achat, erreur, pourboire.">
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
            Annuler
          </Button>
          <Button onClick={addMovement} disabled={submitting || !session}>
            {submitting ? 'Enregistrement…' : 'Enregistrer'}
          </Button>
        </div>
      </Modal>
    </StaffLayout>
  );
}
