import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';
import { useTranslation } from '../i18n/I18nProvider';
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
  { value: 'libre', labelKey: 'tables.statuses.libre' },
  { value: 'occupee', labelKey: 'tables.statuses.occupee' },
  { value: 'attente_paiement', labelKey: 'tables.statuses.attente_paiement' },
  { value: 'en_preparation', labelKey: 'tables.statuses.en_preparation' },
  { value: 'prete', labelKey: 'tables.statuses.prete' },
  { value: 'addition_demandee', labelKey: 'tables.statuses.addition_demandee' },
  { value: 'a_nettoyer', labelKey: 'tables.statuses.a_nettoyer' },
];

const STATUS_LABELS = Object.fromEntries(TABLE_STATUSES.map((item) => [item.value, item.labelKey]));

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
  const { t } = useTranslation();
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
      setError(err.message || t('tables.loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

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
      setError(err.message || t('common.createError'));
    } finally {
      setSaving(false);
    }
  };

  const deleteZone = async (zone) => {
    if (!window.confirm(t('tables.confirmDeleteZone', { name: zone.name }))) return;
    try {
      await api(`/api/zones/${zone.id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err.message || t('common.deleteError'));
    }
  };

  const addTable = async (event) => {
    event.preventDefault();
    const number = Number(tableForm.number);
    if (!Number.isInteger(number) || number < 1) {
      setError(t('tables.invalidNumber'));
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
      setError(err.message || t('common.createError'));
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
      setError(err.message || t('common.createError'));
    }
  };

  const regenerateQr = async () => {
    if (!qrState) return;
    if (!window.confirm(t('tables.regenConfirm'))) return;
    setSaving(true);
    try {
      const data = await api(`/api/tables/${qrState.table.id}/qr`, { method: 'POST' });
      setQrState({ table: qrState.table, qrData: data.qrData, qrImage: data.qrImage });
      setCopied(false);
      await load();
    } catch (err) {
      setError(err.message || t('common.updateError'));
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
      setError(err.message || t('common.updateError'));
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
      setError(t('tables.invalidNumber'));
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
      setError(err.message || t('common.updateError'));
    } finally {
      setSaving(false);
    }
  };

  const deleteTable = async (table) => {
    if (!window.confirm(t('tables.confirmDeleteTable', { number: table.number }))) return;
    try {
      await api(`/api/tables/${table.id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err.message || t('common.deleteError'));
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
    <StaffLayout title={t('tables.title')} subtitle={t('tables.subtitle')} wide>
      {error && (
        <p role="alert" className="mb-4 rounded-btn border border-danger/30 bg-danger/10 px-3 py-2 text-sm font-semibold text-danger">
          {error}
        </p>
      )}

      {canManage && (
        <div className="mb-4 grid gap-4 lg:grid-cols-2">
          <Card className="p-4">
            <h2 className="font-display text-xl font-bold text-ink">{t('tables.zones')}</h2>
            <form onSubmit={addZone} className="mt-3 flex gap-2">
              <Input
                value={zoneName}
                onChange={(event) => setZoneName(event.target.value)}
                placeholder="Ex : Terrasse"
                aria-label="Nom de la nouvelle zone"
              />
              <Button type="submit" disabled={saving || !zoneName.trim()}>
                {t('tables.addZone')}
              </Button>
            </form>
            <ul className="mt-3 flex flex-wrap gap-2">
              {zones.length === 0 ? (
                <li className="text-xs text-muted">{t('tables.noZones')}</li>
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
                      aria-label={`${t('tables.deleteZone')} ${zone.name}`}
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
            <h2 className="font-display text-xl font-bold text-ink">{t('tables.newTable')}</h2>
            <form onSubmit={addTable} className="mt-3 grid gap-3 sm:grid-cols-[110px_1fr_auto] sm:items-end">
              <Field label={t('tables.number')}>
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
              <Field label={t('tables.zone')}>
                <Select
                  value={tableForm.zoneId}
                  onChange={(event) =>
                    setTableForm((previous) => ({ ...previous, zoneId: event.target.value }))
                  }
                >
                  <option value="">{t('tables.noZone')}</option>
                  {zones.map((zone) => (
                    <option key={zone.id} value={zone.id}>
                      {zone.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button type="submit" disabled={saving || !tableForm.number}>
                {t('tables.addTable')}
              </Button>
            </form>
          </Card>
        </div>
      )}

      {loading ? (
        <Spinner label={t('tables.loading')} className="min-h-[40vh]" />
      ) : tables.length === 0 ? (
        <EmptyState
          icon="◇"
          title={t('tables.noTables')}
          text={canManage ? t('tables.noTablesText') : t('tables.noTablesReadonly')}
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
                  <p className="mt-1 text-xs text-muted">{table.zone_name || t('tables.noZone')}</p>
                </div>
                <Badge tone={statusTone(table.status)}>
                  {STATUS_LABELS[table.status] ? t(STATUS_LABELS[table.status]) : table.status}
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
                        {t(status.labelKey)}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
              {canManage && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" onClick={() => openQr(table)}>
                    {t('tables.qrCode')}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => openEdit(table)}>
                    {t('common.edit')}
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => deleteTable(table)}>
                    {t('common.delete')}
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
        title={t('tables.qrTitle', { number: qrState?.table?.number ?? '' })}
        maxWidth="max-w-md"
        footer={
          qrState && canManage ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={regenerateQr} disabled={saving}>
                {t('tables.regenerate')}
              </Button>
              <Button as="a" href={qrState.qrImage} download={`qr-table-${qrState.table.number}.png`}>
                {t('tables.downloadQr')}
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
              <p className="text-[10px] font-bold uppercase tracking-wide text-muted">{t('tables.qrLink')}</p>
              <p className="mt-1 break-all text-[11px] text-ink">{qrState.qrData}</p>
            </div>
            <Button variant="secondary" size="sm" onClick={copyLink} className="w-full">
              {copied ? t('tables.copied') : t('tables.copyLink')}
            </Button>
            <p className="text-[11px] text-muted">
              {t('tables.qrHint')}
            </p>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(editState)}
        onClose={() => setEditState(null)}
        title={t('tables.editTable')}
        maxWidth="max-w-md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditState(null)} disabled={saving}>
              {t('common.cancel')}
            </Button>
            <Button onClick={saveTable} disabled={saving}>
              {saving ? t('common.saving') : t('common.save')}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <Field label={t('tables.number')}>
            <Input
              type="number"
              min="1"
              max="999"
              value={editForm.number}
              onChange={(event) => setEditForm((prev) => ({ ...prev, number: event.target.value }))}
            />
          </Field>
          <Field label={t('tables.zone')}>
            <Select
              value={editForm.zoneId}
              onChange={(event) => setEditForm((prev) => ({ ...prev, zoneId: event.target.value }))}
            >
              <option value="">{t('tables.noZone')}</option>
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
