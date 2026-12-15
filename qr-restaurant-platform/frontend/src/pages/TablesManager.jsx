import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';
import StaffLayout from '../components/StaffLayout';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  Select,
  Spinner,
} from '../components/ui';

const TABLE_STATUSES = [
  { value: 'libre', label: 'Libre' },
  { value: 'occupee', label: 'Occupée' },
  { value: 'attente_paiement', label: 'Paiement en attente' },
  { value: 'en_preparation', label: 'En préparation' },
  { value: 'prete', label: 'Prête' },
  { value: 'addition_demandee', label: 'Addition demandée' },
  { value: 'a_nettoyer', label: 'À nettoyer' },
];

const STATUS_LABELS = Object.fromEntries(TABLE_STATUSES.map((item) => [item.value, item.label]));

function statusTone(status) {
  switch (status) {
    case 'libre':
      return 'success';
    case 'occupee':
    case 'en_preparation':
      return 'primary';
    case 'attente_paiement':
    case 'prete':
    case 'addition_demandee':
      return 'warning';
    default:
      return 'neutral';
  }
}

export default function TablesManager() {
  const { user } = useAuth();
  const canManage = user.role === 'manager';
  const canStatus = ['manager', 'server'].includes(user.role);

  const [tables, setTables] = useState([]);
  const [zones, setZones] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [zoneName, setZoneName] = useState('');
  const [tableForm, setTableForm] = useState({ number: '', zoneId: '' });
  const [qrState, setQrState] = useState(null);
  const [editState, setEditState] = useState(null);
  const [editForm, setEditForm] = useState({ number: '', zoneId: '' });
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const [tablesData, zonesData] = await Promise.all([
        api('/api/tables'),
        api('/api/zones'),
      ]);
      setTables(tablesData);
      setZones(zonesData);
      setError('');
    } catch (err) {
      setError(err.message || 'Impossible de charger les tables');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const addZone = async (event) => {
    event.preventDefault();
    if (!zoneName.trim()) return;
    setSaving(true);
    try {
      await api('/api/zones', { method: 'POST', body: { name: zoneName.trim() } });
      setZoneName('');
      await load();
    } catch (err) {
      setError(err.message || 'Impossible d’ajouter la zone');
    } finally {
      setSaving(false);
    }
  };

  const deleteZone = async (zone) => {
    if (!window.confirm(`Supprimer la zone « ${zone.name} » ?`)) return;
    try {
      await api(`/api/zones/${zone.id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err.message || 'Suppression impossible');
    }
  };

  const addTable = async (event) => {
    event.preventDefault();
    const number = Number(tableForm.number);
    if (!Number.isInteger(number) || number < 1) {
      setError('Le numéro de table doit être un entier positif.');
      return;
    }
    setSaving(true);
    try {
      const created = await api('/api/tables', {
        method: 'POST',
        body: { number, zoneId: tableForm.zoneId || undefined },
      });
      setTableForm({ number: '', zoneId: '' });
      await load();
      setQrState({
        table: created,
        qrData: created.qrData,
        qrImage: created.qrImage,
      });
      setCopied(false);
    } catch (err) {
      setError(err.message || 'Impossible d’ajouter la table');
    } finally {
      setSaving(false);
    }
  };

  const openQr = async (table) => {
    try {
      const data = await api(`/api/tables/${table.id}/qr`);
      setQrState({ table, qrData: data.qrData, qrImage: data.qrImage });
      setCopied(false);
    } catch (err) {
      setError(err.message || 'Impossible de générer le QR code');
    }
  };

  const regenerateQr = async () => {
    if (!qrState) return;
    if (!window.confirm('Régénérer le QR code invalide l’ancien. Continuer ?')) return;
    setSaving(true);
    try {
      const data = await api(`/api/tables/${qrState.table.id}/qr`, { method: 'POST' });
      setQrState({ table: qrState.table, qrData: data.qrData, qrImage: data.qrImage });
      setCopied(false);
      await load();
    } catch (err) {
      setError(err.message || 'Régénération impossible');
    } finally {
      setSaving(false);
    }
  };

  const updateStatus = async (table, status) => {
    try {
      const updated = await api(`/api/tables/${table.id}/status`, {
        method: 'PATCH',
        body: { status },
      });
      setTables((previous) =>
        previous.map((item) => (item.id === table.id ? { ...item, status: updated.status } : item))
      );
    } catch (err) {
      setError(err.message || 'Mise à jour du statut impossible');
    }
  };

  const openEdit = (table) => {
    setEditForm({ number: String(table.number), zoneId: table.zone_id || '' });
    setEditState(table);
  };

  const saveTable = async () => {
    if (!editState) return;
    const number = Number(editForm.number);
    if (!Number.isInteger(number) || number < 1) {
      setError('Numéro de table invalide.');
      return;
    }
    setSaving(true);
    try {
      await api(`/api/tables/${editState.id}`, {
        method: 'PATCH',
        body: { number, zoneId: editForm.zoneId || null },
      });
      setEditState(null);
      await load();
    } catch (err) {
      setError(err.message || 'Modification impossible');
    } finally {
      setSaving(false);
    }
  };

  const deleteTable = async (table) => {
    if (!window.confirm(`Supprimer la table ${table.number} ?`)) return;
    try {
      await api(`/api/tables/${table.id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err.message || 'Suppression impossible');
    }
  };

  const copyLink = async () => {
    if (!qrState?.qrData) return;
    try {
      await navigator.clipboard.writeText(qrState.qrData);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError('Copie impossible : sélectionnez le lien manuellement.');
    }
  };

  return (
    <StaffLayout title="Tables & QR" subtitle="Zones, tables, QR codes et états de salle" wide>
      {error && (
        <p role="alert" className="mb-4 rounded-btn border border-danger/30 bg-danger/10 px-3 py-2 text-sm font-semibold text-danger">
          {error}
        </p>
      )}

      {canManage && (
        <div className="mb-4 grid gap-4 lg:grid-cols-2">
          <Card className="p-4">
            <h2 className="font-display text-xl font-bold text-ink">Zones</h2>
            <form onSubmit={addZone} className="mt-3 flex gap-2">
              <Input
                value={zoneName}
                onChange={(event) => setZoneName(event.target.value)}
                placeholder="Ex : Terrasse"
                aria-label="Nom de la nouvelle zone"
              />
              <Button type="submit" disabled={saving || !zoneName.trim()}>
                Ajouter
              </Button>
            </form>
            <ul className="mt-3 flex flex-wrap gap-2">
              {zones.length === 0 ? (
                <li className="text-xs text-muted">Aucune zone pour l’instant.</li>
              ) : (
                zones.map((zone) => (
                  <li
                    key={zone.id}
                    className="flex items-center gap-2 rounded-full border border-line bg-background px-3 py-1.5 text-xs font-semibold text-ink"
                  >
                    {zone.name}
                    <span className="text-[10px] text-muted">({zone.tables})</span>
                    <button
                      type="button"
                      onClick={() => deleteZone(zone)}
                      aria-label={`Supprimer la zone ${zone.name}`}
                      className="text-danger hover:underline"
                    >
                      ×
                    </button>
                  </li>
                ))
              )}
            </ul>
          </Card>

          <Card className="p-4">
            <h2 className="font-display text-xl font-bold text-ink">Nouvelle table</h2>
            <form onSubmit={addTable} className="mt-3 grid gap-3 sm:grid-cols-[110px_1fr_auto] sm:items-end">
              <Field label="Numéro">
                <Input
                  type="number"
                  min="1"
                  max="999"
                  value={tableForm.number}
                  onChange={(event) =>
                    setTableForm((previous) => ({ ...previous, number: event.target.value }))
                  }
                  placeholder="9"
                />
              </Field>
              <Field label="Zone">
                <Select
                  value={tableForm.zoneId}
                  onChange={(event) =>
                    setTableForm((previous) => ({ ...previous, zoneId: event.target.value }))
                  }
                >
                  <option value="">Sans zone</option>
                  {zones.map((zone) => (
                    <option key={zone.id} value={zone.id}>
                      {zone.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button type="submit" disabled={saving || !tableForm.number}>
                Ajouter
              </Button>
            </form>
          </Card>
        </div>
      )}

      {loading ? (
        <Spinner label="Chargement des tables…" className="min-h-[40vh]" />
      ) : tables.length === 0 ? (
        <EmptyState
          icon="◇"
          title="Aucune table"
          text={canManage ? 'Ajoutez votre première table pour générer son QR code.' : 'Le restaurant n’a pas encore de table configurée.'}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tables.map((table) => (
            <Card key={table.id} className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-display text-3xl font-bold leading-none text-ink">
                    {table.number}
                  </p>
                  <p className="mt-1 text-xs text-muted">{table.zone_name || 'Sans zone'}</p>
                </div>
                <Badge tone={statusTone(table.status)}>
                  {STATUS_LABELS[table.status] || table.status}
                </Badge>
              </div>
              {canStatus && (
                <Field label="État de la table" className="mt-4">
                  <Select
                    value={table.status}
                    onChange={(event) => updateStatus(table, event.target.value)}
                  >
                    {TABLE_STATUSES.map((status) => (
                      <option key={status.value} value={status.value}>
                        {status.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
              {canManage && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" onClick={() => openQr(table)}>
                    QR code
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => openEdit(table)}>
                    Modifier
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => deleteTable(table)}>
                    Supprimer
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(qrState)}
        onClose={() => setQrState(null)}
        title={`QR code · Table ${qrState?.table?.number ?? ''}`}
        maxWidth="max-w-md"
        footer={
          qrState && canManage ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={regenerateQr} disabled={saving}>
                Régénérer
              </Button>
              <Button as="a" href={qrState.qrImage} download={`qr-table-${qrState.table.number}.png`}>
                Télécharger le QR
              </Button>
            </div>
          ) : undefined
        }
      >
        {qrState && (
          <div className="flex flex-col items-center gap-4 text-center">
            <img
              src={qrState.qrImage}
              alt={`QR code de la table ${qrState.table.number}`}
              className="h-64 w-64 rounded-card border border-line bg-white p-3"
            />
            <div className="w-full rounded-btn border border-line bg-background px-3 py-2 text-left">
              <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Lien de la table</p>
              <p className="mt-1 break-all text-[11px] text-ink">{qrState.qrData}</p>
            </div>
            <Button variant="secondary" size="sm" onClick={copyLink} className="w-full">
              {copied ? 'Lien copié' : 'Copier le lien'}
            </Button>
            <p className="text-[11px] text-muted">
              Imprimez ce QR et posez-le sur la table. Le client scanne, choisit et paie depuis son
              téléphone.
            </p>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(editState)}
        onClose={() => setEditState(null)}
        title="Modifier la table"
        maxWidth="max-w-md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditState(null)} disabled={saving}>
              Annuler
            </Button>
            <Button onClick={saveTable} disabled={saving}>
              {saving ? 'Enregistrement…' : 'Enregistrer'}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <Field label="Numéro">
            <Input
              type="number"
              min="1"
              max="999"
              value={editForm.number}
              onChange={(event) => setEditForm((prev) => ({ ...prev, number: event.target.value }))}
            />
          </Field>
          <Field label="Zone">
            <Select
              value={editForm.zoneId}
              onChange={(event) => setEditForm((prev) => ({ ...prev, zoneId: event.target.value }))}
            >
              <option value="">Sans zone</option>
              {zones.map((zone) => (
                <option key={zone.id} value={zone.id}>
                  {zone.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Modal>
    </StaffLayout>
  );
}
