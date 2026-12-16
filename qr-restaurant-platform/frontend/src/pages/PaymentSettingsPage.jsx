import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';
import StaffLayout from '../components/StaffLayout';
import { Badge, Button, Card, EmptyState, Field, Input, Select, Spinner, Toggle } from '../components/ui';

export default function PaymentSettingsPage() {
  const { restaurant } = useAuth();
  const [providers, setProviders] = useState([]);
  const [credentials, setCredentials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [saving, setSaving] = useState(null);
  const [forms, setForms] = useState({});

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [providersData, credentialsData] = await Promise.all([
        api('/api/payment-credentials/providers'),
        api('/api/payment-credentials/credentials'),
      ]);
      setProviders(providersData || []);
      setCredentials(credentialsData || []);

      // Initialise les formulaires avec l'état existant.
      const initialForms = {};
      for (const cred of credentialsData || []) {
        initialForms[cred.provider] = {
          environment: cred.environment || 'sandbox',
          enabled: cred.enabled || false,
          config: { ...(cred.config || {}) },
        };
      }
      setForms(initialForms);
    } catch (err) {
      setError(err.message || 'Impossible de charger la configuration');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(''), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  const getForm = (provider) => {
    return (
      forms[provider] || {
        environment: 'sandbox',
        enabled: false,
        config: {},
      }
    );
  };

  const setField = (provider, key, value) => {
    setForms((previous) => {
      const current = previous[provider] || { environment: 'sandbox', enabled: false, config: {} };
      return {
        ...previous,
        [provider]: {
          ...current,
          config: { ...current.config, [key]: value },
        },
      };
    });
  };

  const setEnvironment = (provider, value) => {
    setForms((previous) => {
      const current = previous[provider] || { environment: 'sandbox', enabled: false, config: {} };
      return { ...previous, [provider]: { ...current, environment: value } };
    });
  };

  const setEnabled = (provider, value) => {
    setForms((previous) => {
      const current = previous[provider] || { environment: 'sandbox', enabled: false, config: {} };
      return { ...previous, [provider]: { ...current, enabled: value } };
    });
  };

  const save = async (provider) => {
    setSaving(provider);
    setError('');
    try {
      const form = getForm(provider);
      await api(`/api/payment-credentials/credentials/${provider}`, {
        method: 'PUT',
        body: {
          environment: form.environment,
          enabled: form.enabled,
          config: form.config,
        },
      });
      setToast(`Identifiants ${provider} enregistrés.`);
      load();
    } catch (err) {
      setError(err.message || 'Enregistrement impossible');
    } finally {
      setSaving(null);
    }
  };

  const remove = async (provider) => {
    setSaving(provider);
    setError('');
    try {
      await api(`/api/payment-credentials/credentials/${provider}`, { method: 'DELETE' });
      setToast(`Identifiants ${provider} supprimés.`);
      load();
    } catch (err) {
      setError(err.message || 'Suppression impossible');
    } finally {
      setSaving(null);
    }
  };

  return (
    <StaffLayout
      title="Paiement Mobile Money"
      subtitle="Identifiants marchands MTN MoMo et Orange Money"
      wide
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

      {loading ? (
        <Spinner label="Chargement des prestataires…" className="min-h-[40vh]" />
      ) : providers.length === 0 ? (
        <EmptyState icon="◇" title="Aucun prestataire disponible" text="Aucun prestataire de paiement Mobile Money n'est configuré." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {providers.map((provider) => {
            const form = getForm(provider.id);
            const existing = credentials.find((c) => c.provider === provider.id);
            const configured = Boolean(existing);

            return (
              <Card key={provider.id} className="flex flex-col p-4">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-bold text-ink">{provider.label}</h3>
                    <p className="text-[11px] text-muted">
                      {configured
                        ? `${existing.environment === 'production' ? 'Production' : 'Sandbox'} · ${
                            existing.enabled ? 'Activé' : 'Désactivé'
                          }`
                        : 'Non configuré'}
                    </p>
                  </div>
                  <Toggle
                    checked={form.enabled}
                    onChange={(value) => setEnabled(provider.id, value)}
                    label={`Activer ${provider.label}`}
                  />
                </div>

                <div className="space-y-3">
                  <Field label="Environnement">
                    <Select
                      value={form.environment}
                      onChange={(event) => setEnvironment(provider.id, event.target.value)}
                    >
                      <option value="sandbox">Sandbox (test)</option>
                      <option value="production">Production</option>
                    </Select>
                  </Field>

                  {provider.fields.map((field) => (
                    <Field
                      key={field.key}
                      label={field.label}
                      hint={field.secret ? 'Valeur masquée — laissez vide pour conserver le secret existant.' : undefined}
                    >
                      <Input
                        type={field.secret ? 'password' : 'text'}
                        value={form.config[field.key] ?? ''}
                        onChange={(event) => setField(provider.id, field.key, event.target.value)}
                        placeholder={field.secret ? '••••••••' : ''}
                        autoComplete="off"
                      />
                    </Field>
                  ))}
                </div>

                <div className="mt-4 flex gap-2">
                  <Button
                    className="flex-1"
                    onClick={() => save(provider.id)}
                    disabled={saving === provider.id}
                  >
                    {saving === provider.id ? 'Enregistrement…' : 'Enregistrer'}
                  </Button>
                  {configured && (
                    <Button
                      variant="danger"
                      onClick={() => remove(provider.id)}
                      disabled={saving === provider.id}
                    >
                      Supprimer
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <div className="mt-5 rounded-card border border-line bg-surface p-4 text-xs leading-relaxed text-muted">
        <p className="font-bold text-ink">À savoir</p>
        <p className="mt-1">
          Ces identifiants sont stockés côté serveur et ne sont jamais renvoyés au navigateur en
          clair. En environnement <strong>sandbox</strong>, aucun argent réel n'est débité.
          Pour activer les vrais paiements, passez en <strong>production</strong> avec les
          identifiants fournis par MTN / Orange, puis configurez l'URL de notification (webhook)
          sur votre console marchand vers{' '}
          <code className="break-all">/api/payments/webhook/&lt;prestataire&gt;</code>.
        </p>
      </div>
    </StaffLayout>
  );
}
