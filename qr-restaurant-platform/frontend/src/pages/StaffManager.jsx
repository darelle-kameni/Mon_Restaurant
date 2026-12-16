import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';
import { formatDateTime } from '../lib/format';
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
  Toggle,
} from '../components/ui';

const STAFF_ROLES = ['manager', 'cook', 'server', 'cashier'];

export default function StaffManager() {
  const { user } = useAuth();
  const { t } = useTranslation();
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
      setError(err.message || t('staff.loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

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
      setFormError(t('staff.requiredError'));
      return;
    }
    if (form.password.length < 8) {
      setFormError(t('staff.lengthError'));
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
      setFormError(err.message || t('common.createError'));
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
      setError(err.message || t('common.updateError'));
    }
  };

  return (
    <StaffLayout title={t('staff.title')} subtitle={t('staff.subtitle')} wide>
      {error && (
        <p role="alert" className="mb-4 rounded-btn border border-danger/30 bg-danger/10 px-3 py-2 text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      <div className="mb-4">
        <Button onClick={openCreate}>{t('staff.addMember')}</Button>
      </div>

      {loading ? (
        <Spinner label={t('staff.loading')} className="min-h-[40vh]" />
      ) : staff.length === 0 ? (
        <EmptyState
          icon="◇"
          title={t('staff.emptyTitle')}
          text={t('staff.emptyText')}
          action={<Button onClick={openCreate}>{t('staff.addMember')}</Button>}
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
                      {t('roles.' + member.role) || member.role}
                    </Badge>
                    {!member.active && <Badge tone="danger">{t('common.disabled')}</Badge>}
                    {member.id === user.id && <Badge tone="success">{t('common.you')}</Badge>}
                  </div>
                  <p className="mt-0.5 text-xs text-muted">{member.email}</p>
                  <p className="text-[11px] text-muted">{t('staff.addedOn')} {formatDateTime(member.created_at)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-muted">
                    {member.active ? t('common.active') : t('common.inactive')}
                  </span>
                  <Toggle
                    checked={Boolean(member.active)}
                    disabled={member.id === user.id}
                    label={t('staff.toggleLabel', { email: member.email })}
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
        title={t('staff.newMember')}
        maxWidth="max-w-md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              {t('common.cancel')}
            </Button>
            <Button onClick={save} disabled={saving}>
              {saving ? t('staff.creating') : t('staff.createAccount')}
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
          <Field label={t('staff.name')}>
            <Input
              value={form.name}
              onChange={(event) => setForm((previous) => ({ ...previous, name: event.target.value }))}
              maxLength={120}
              placeholder="Ex : Awa"
            />
          </Field>
          <Field label={t('staff.email')}>
            <Input
              type="email"
              value={form.email}
              onChange={(event) => setForm((previous) => ({ ...previous, email: event.target.value }))}
              autoComplete="off"
              placeholder="prenom@restaurant.fr"
            />
          </Field>
          <Field label={t('staff.password')} hint={t('staff.passwordHint')}>
            <Input
              type="password"
              value={form.password}
              onChange={(event) => setForm((previous) => ({ ...previous, password: event.target.value }))}
              autoComplete="new-password"
            />
          </Field>
          <Field label={t('staff.role')}>
            <Select
              value={form.role}
              onChange={(event) => setForm((previous) => ({ ...previous, role: event.target.value }))}
            >
              {STAFF_ROLES.map((role) => (
                <option key={role} value={role}>
                  {t('roles.' + role)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Modal>
    </StaffLayout>
  );
}
