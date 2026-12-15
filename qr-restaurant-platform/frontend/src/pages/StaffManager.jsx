import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';
import { formatDateTime } from '../lib/format';
import { ROLE_LABELS } from '../lib/roles';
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
  Toggle,
} from '../components/ui';

const STAFF_ROLES = [
  { value: 'manager', label: 'Gérant' },
  { value: 'cook', label: 'Cuisinier' },
  { value: 'server', label: 'Serveur' },
  { value: 'cashier', label: 'Caissier' },
];

export default function StaffManager() {
  const { user } = useAuth();
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'cook' });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api('/api/staff');
      setStaff(data);
      setError('');
    } catch (err) {
      setError(err.message || 'Impossible de charger l’équipe');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setForm({ name: '', email: '', password: '', role: 'cook' });
    setFormError('');
    setModalOpen(true);
  };

  const save = async () => {
    if (!form.email.trim() || !form.password) {
      setFormError('Email et mot de passe sont requis.');
      return;
    }
    if (form.password.length < 8) {
      setFormError('Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      await api('/api/staff', {
        method: 'POST',
        body: {
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
          role: form.role,
        },
      });
      setModalOpen(false);
      await load();
    } catch (err) {
      setFormError(err.message || 'Création impossible');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (member) => {
    try {
      const updated = await api(`/api/staff/${member.id}`, {
        method: 'PATCH',
        body: { active: !member.active },
      });
      setStaff((previous) =>
        previous.map((item) => (item.id === member.id ? { ...item, active: updated.active } : item))
      );
      setError('');
    } catch (err) {
      setError(err.message || 'Mise à jour impossible');
    }
  };

  return (
    <StaffLayout title="Équipe" subtitle="Comptes du personnel et rôles" wide>
      {error && (
        <p role="alert" className="mb-4 rounded-btn border border-danger/30 bg-danger/10 px-3 py-2 text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      <div className="mb-4">
        <Button onClick={openCreate}>Ajouter un membre</Button>
      </div>

      {loading ? (
        <Spinner label="Chargement de l’équipe…" className="min-h-[40vh]" />
      ) : staff.length === 0 ? (
        <EmptyState
          icon="◇"
          title="Aucun membre du personnel"
          text="Créez des comptes pour la cuisine, la salle et la caisse."
          action={<Button onClick={openCreate}>Ajouter un membre</Button>}
        />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {staff.map((member) => (
              <li key={member.id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-bold text-ink">{member.name || member.email}</p>
                    <Badge tone={member.role === 'manager' ? 'primary' : 'neutral'}>
                      {ROLE_LABELS[member.role] || member.role}
                    </Badge>
                    {!member.active && <Badge tone="danger">Désactivé</Badge>}
                    {member.id === user.id && <Badge tone="success">Vous</Badge>}
                  </div>
                  <p className="mt-0.5 text-xs text-muted">{member.email}</p>
                  <p className="text-[11px] text-muted">Ajouté le {formatDateTime(member.created_at)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-muted">
                    {member.active ? 'Actif' : 'Inactif'}
                  </span>
                  <Toggle
                    checked={Boolean(member.active)}
                    disabled={member.id === user.id}
                    label={`Activer ou désactiver ${member.email}`}
                    onChange={() => toggleActive(member)}
                  />
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Nouveau membre"
        maxWidth="max-w-md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Annuler
            </Button>
            <Button onClick={save} disabled={saving}>
              {saving ? 'Création…' : 'Créer le compte'}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          {formError && (
            <p role="alert" className="rounded-btn border border-danger/30 bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">
              {formError}
            </p>
          )}
          <Field label="Nom">
            <Input
              value={form.name}
              onChange={(event) => setForm((previous) => ({ ...previous, name: event.target.value }))}
              maxLength={120}
              placeholder="Ex : Awa"
            />
          </Field>
          <Field label="Email">
            <Input
              type="email"
              value={form.email}
              onChange={(event) => setForm((previous) => ({ ...previous, email: event.target.value }))}
              autoComplete="off"
              placeholder="prenom@restaurant.fr"
            />
          </Field>
          <Field label="Mot de passe" hint="8 caractères minimum.">
            <Input
              type="password"
              value={form.password}
              onChange={(event) => setForm((previous) => ({ ...previous, password: event.target.value }))}
              autoComplete="new-password"
            />
          </Field>
          <Field label="Rôle">
            <Select
              value={form.role}
              onChange={(event) => setForm((previous) => ({ ...previous, role: event.target.value }))}
            >
              {STAFF_ROLES.map((role) => (
                <option key={role.value} value={role.value}>
                  {role.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Modal>
    </StaffLayout>
  );
}
