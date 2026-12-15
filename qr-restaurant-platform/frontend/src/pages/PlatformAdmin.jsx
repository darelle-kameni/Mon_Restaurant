import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatDateTime } from '../lib/format';
import StaffLayout from '../components/StaffLayout';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Spinner,
} from '../components/ui';

export default function PlatformAdmin() {
  const [restaurants, setRestaurants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    name: '',
    slug: '',
    managerName: '',
    managerEmail: '',
    managerPassword: '',
  });
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await api('/api/restaurants');
      setRestaurants(data);
      setError('');
    } catch (err) {
      setError(err.message || 'Impossible de charger les restaurants');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async (event) => {
    event.preventDefault();
    if (!form.name.trim()) {
      setError('Le nom du restaurant est requis.');
      return;
    }
    let manager;
    if (form.managerEmail.trim()) {
      if (!form.managerPassword || form.managerPassword.length < 8) {
        setError('Le mot de passe du gérant doit contenir au moins 8 caractères.');
        return;
      }
      manager = {
        email: form.managerEmail.trim(),
        password: form.managerPassword,
        name: form.managerName.trim() || undefined,
      };
    }
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const created = await api('/api/restaurants', {
        method: 'POST',
        body: {
          name: form.name.trim(),
          slug: form.slug.trim() || undefined,
          manager,
        },
      });
      setSuccess(`Espace « ${created.name} » créé.`);
      setForm({ name: '', slug: '', managerName: '', managerEmail: '', managerPassword: '' });
      await load();
    } catch (err) {
      setError(err.message || 'Création impossible');
    } finally {
      setSaving(false);
    }
  };

  return (
    <StaffLayout
      title="Administration plateforme"
      subtitle="Créer et superviser les espaces restaurants"
      backTo={null}
      wide
    >
      {error && (
        <p role="alert" className="mb-4 rounded-btn border border-danger/30 bg-danger/10 px-3 py-2 text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="mb-4 rounded-btn border border-success/30 bg-success/10 px-3 py-2 text-sm font-semibold text-success">
          {success}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[0.85fr_1.15fr] lg:items-start">
        <Card className="p-4 sm:p-5">
          <h2 className="font-display text-xl font-bold text-ink">Nouvel espace restaurant</h2>
          <p className="mt-1 text-xs text-muted">
            Un gérant est créé en même temps que l’espace, si son email est renseigné.
          </p>
          <form onSubmit={submit} className="mt-4 space-y-3">
            <Field label="Nom du restaurant">
              <Input
                value={form.name}
                onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
                placeholder="Ex : Ndop & Saveurs"
              />
            </Field>
            <Field label="Identifiant (slug)" hint="Facultatif — généré depuis le nom.">
              <Input
                value={form.slug}
                onChange={(event) => setForm((prev) => ({ ...prev, slug: event.target.value }))}
                placeholder="ndop-saveurs"
                spellCheck="false"
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nom du gérant">
                <Input
                  value={form.managerName}
                  onChange={(event) => setForm((prev) => ({ ...prev, managerName: event.target.value }))}
                  placeholder="Facultatif"
                />
              </Field>
              <Field label="Email du gérant">
                <Input
                  type="email"
                  value={form.managerEmail}
                  onChange={(event) => setForm((prev) => ({ ...prev, managerEmail: event.target.value }))}
                  placeholder="gerant@restaurant.fr"
                />
              </Field>
            </div>
            <Field label="Mot de passe du gérant" hint="8 caractères minimum.">
              <Input
                type="password"
                value={form.managerPassword}
                onChange={(event) => setForm((prev) => ({ ...prev, managerPassword: event.target.value }))}
                autoComplete="new-password"
              />
            </Field>
            <Button type="submit" className="w-full" disabled={saving}>
              {saving ? 'Création…' : 'Créer l’espace restaurant'}
            </Button>
          </form>
        </Card>

        <div>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-ink">Restaurants</h2>
            <span className="text-xs text-muted">{restaurants.length} espace(s)</span>
          </div>
          {loading ? (
            <Spinner label="Chargement…" />
          ) : restaurants.length === 0 ? (
            <EmptyState icon="◇" title="Aucun restaurant" text="Créez le premier espace." />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {restaurants.map((restaurant) => (
                <Card key={restaurant.id} className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-display text-lg font-bold text-ink">
                        {restaurant.name}
                      </p>
                      <p className="text-[11px] text-muted">/{restaurant.slug}</p>
                    </div>
                    <Badge tone={restaurant.active ? 'success' : 'danger'}>
                      {restaurant.active ? 'Actif' : 'Inactif'}
                    </Badge>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-muted">
                    <span className="rounded-full bg-background px-2.5 py-1">
                      {restaurant.currency}
                    </span>
                    <span className="rounded-full bg-background px-2.5 py-1">
                      {restaurant.tables} table(s)
                    </span>
                    <span className="rounded-full bg-background px-2.5 py-1">
                      {restaurant.managers} gérant(s)
                    </span>
                  </div>
                  <p className="mt-3 text-[10px] text-muted">
                    Créé le {formatDateTime(restaurant.created_at)}
                  </p>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>
    </StaffLayout>
  );
}
