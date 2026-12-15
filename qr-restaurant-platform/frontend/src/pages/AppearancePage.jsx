import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';
import { useTheme, PRESETS, DEFAULT_THEME, computeThemeVars } from '../theme/ThemeProvider';
import {
  bestTextContrast,
  contrastRatio,
  formatRatio,
  normalizeHex,
  pickReadableText,
} from '../theme/color';
import { formatPrice } from '../lib/format';
import StaffLayout from '../components/StaffLayout';
import { NdopBackdrop, NdopBand, NdopDivider, RestaurantMark } from '../components/Ndop';
import { Button, Card, Field, Input, Toggle } from '../components/ui';

const COLOR_FIELDS = [
  { key: 'primary', label: 'Couleur principale' },
  { key: 'secondary', label: 'Couleur secondaire' },
  { key: 'background', label: 'Couleur de fond' },
];

export default function AppearancePage() {
  const { restaurant, refresh } = useAuth();
  const { applyTheme } = useTheme();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [draft, setDraft] = useState({
    primary: DEFAULT_THEME.primary,
    secondary: DEFAULT_THEME.secondary,
    background: DEFAULT_THEME.background,
    logo: DEFAULT_THEME.logo,
    ndop: true,
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!restaurant) return;
    const theme = restaurant.settings?.theme || {};
    setName(restaurant.name || '');
    setPhone(restaurant.phone || '');
    setDraft({
      primary: theme.primary || DEFAULT_THEME.primary,
      secondary: theme.secondary || DEFAULT_THEME.secondary,
      background: theme.background || DEFAULT_THEME.background,
      logo: theme.logo || DEFAULT_THEME.logo,
      ndop: theme.ndop !== false,
    });
  }, [restaurant?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const resolved = useMemo(
    () => ({
      primary: normalizeHex(draft.primary) || DEFAULT_THEME.primary,
      secondary: normalizeHex(draft.secondary) || DEFAULT_THEME.secondary,
      background: normalizeHex(draft.background) || DEFAULT_THEME.background,
    }),
    [draft]
  );

  const primaryRatio = contrastRatio(pickReadableText(resolved.primary), resolved.primary);
  const secondaryRatio = bestTextContrast(resolved.secondary);
  const primaryOk = primaryRatio >= 4.5;
  const allValid = COLOR_FIELDS.every((field) => normalizeHex(draft[field.key]));
  const canSave = allValid && primaryOk && name.trim().length > 0;

  const previewTheme = {
    ...DEFAULT_THEME,
    ...resolved,
    logo: draft.logo || '🥘',
    ndop: draft.ndop,
    restaurantName: name || 'Votre restaurant',
  };
  const previewVars = computeThemeVars(previewTheme);

  const updateField = (key, value) => {
    setDraft((previous) => ({ ...previous, [key]: value }));
  };

  const applyPreset = (preset) => {
    setDraft((previous) => ({
      ...previous,
      primary: preset.primary,
      secondary: preset.secondary,
      background: preset.background,
    }));
  };

  const isActivePreset = (preset) =>
    normalizeHex(preset.primary) === resolved.primary &&
    normalizeHex(preset.secondary) === resolved.secondary &&
    normalizeHex(preset.background) === resolved.background;

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    setSaveError('');
    setSaved(false);
    try {
      await api('/api/restaurants/me', {
        method: 'PATCH',
        body: {
          name: name.trim(),
          phone: phone.trim() || null,
          settings: {
            theme: {
              primary: resolved.primary,
              secondary: resolved.secondary,
              background: resolved.background,
              logo: draft.logo.trim() || '🥘',
              ndop: draft.ndop,
            },
          },
        },
      });
      await refresh();
      applyTheme(
        {
          ...resolved,
          logo: draft.logo.trim() || '🥘',
          ndop: draft.ndop,
          restaurantName: name.trim(),
        },
        { persist: false }
      );
      setSaved(true);
      setTimeout(() => setSaved(false), 3500);
    } catch (err) {
      setSaveError(err.message || 'Enregistrement impossible');
    } finally {
      setSaving(false);
    }
  };

  return (
    <StaffLayout title="Apparence" subtitle="Identité et palette Ndop du restaurant" wide>
      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr] lg:items-start">
        <div className="space-y-4">
          <Card className="p-4 sm:p-5">
            <h2 className="font-display text-xl font-bold text-ink">Identité</h2>
            <p className="mt-1 text-xs text-muted">
              Le nom et la couleur s’affichent sur le menu client et les reçus.
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Field label="Nom du restaurant">
                <Input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={255}
                />
              </Field>
              <Field label="Téléphone">
                <Input
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  maxLength={50}
                  placeholder="+225 07 00 00 00"
                />
              </Field>
              <Field label="Logo (emoji)">
                <Input
                  value={draft.logo}
                  onChange={(event) => updateField('logo', event.target.value)}
                  maxLength={12}
                  placeholder="🥘"
                />
              </Field>
              <div className="flex items-end">
                <div className="flex w-full items-center justify-between rounded-btn border border-line bg-background px-3 py-2.5">
                  <div>
                    <p className="text-xs font-bold text-ink">Motif décoratif ndop</p>
                    <p className="text-[10px] text-muted">Losanges et chevrons en fond</p>
                  </div>
                  <Toggle
                    checked={draft.ndop}
                    label="Activer les motifs ndop"
                    onChange={(value) => updateField('ndop', value)}
                  />
                </div>
              </div>
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <h2 className="font-display text-xl font-bold text-ink">Palette</h2>
            <p className="mt-1 text-xs text-muted">
              Valeurs par défaut : indigo du ndop, écru tissé et blanc.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {PRESETS.map((preset) => {
                const active = isActivePreset(preset);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    aria-pressed={active}
                    className={`flex min-h-[44px] items-center gap-2 rounded-full border px-3 text-xs font-semibold transition-colors ${
                      active ? 'border-primary text-primary' : 'border-line text-ink hover:border-primary/50'
                    }`}
                  >
                    <span className="flex -space-x-1">
                      {[preset.primary, preset.secondary, preset.background].map((color) => (
                        <span
                          key={color}
                          className="h-4 w-4 rounded-full border border-line"
                          style={{ backgroundColor: color }}
                        />
                      ))}
                    </span>
                    {preset.name}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {COLOR_FIELDS.map((field) => {
                const valid = Boolean(normalizeHex(draft[field.key]));
                const colorValue = normalizeHex(draft[field.key]) || '#000000';
                return (
                  <div key={field.key} className="rounded-card border border-line bg-background p-3">
                    <label
                      htmlFor={`color-${field.key}`}
                      className="text-xs font-semibold text-muted"
                    >
                      {field.label}
                    </label>
                    <div className="mt-2 flex items-center gap-2">
                      <input
                        id={`color-${field.key}`}
                        type="color"
                        value={colorValue}
                        onChange={(event) => updateField(field.key, event.target.value.toUpperCase())}
                        aria-label={`${field.label} — sélecteur`}
                        className="h-11 w-12 shrink-0 cursor-pointer rounded-btn border border-line bg-surface"
                      />
                      <input
                        type="text"
                        value={draft[field.key]}
                        onChange={(event) => updateField(field.key, event.target.value)}
                        aria-label={`${field.label} — code hexadécimal`}
                        spellCheck="false"
                        className={`min-h-[44px] w-full rounded-btn border bg-surface px-2 text-sm font-semibold uppercase text-ink outline-none ${
                          valid ? 'border-line focus:border-primary' : 'border-danger'
                        }`}
                      />
                    </div>
                    {!valid && (
                      <p className="mt-1 text-[11px] font-medium text-danger">
                        Code hexadécimal invalide (ex : #1F2D5F).
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mt-4 space-y-2 rounded-card border border-line bg-background p-3 text-xs">
              <p className="flex items-center justify-between gap-2">
                <span className="font-semibold text-ink">Contraste texte / bouton principal</span>
                <span className={primaryOk ? 'font-bold text-success' : 'font-bold text-danger'}>
                  {primaryOk ? 'bon' : 'limite'} · {formatRatio(primaryRatio)}
                </span>
              </p>
              <p className="flex items-center justify-between gap-2 text-muted">
                <span>Contraste bandeau secondaire</span>
                <span className={secondaryRatio >= 4.5 ? 'font-bold text-success' : 'font-bold text-danger'}>
                  {secondaryRatio >= 4.5 ? 'bon' : 'limite'} · {formatRatio(secondaryRatio)}
                </span>
              </p>
            </div>
          </Card>
        </div>

        <div className="space-y-4 lg:sticky lg:top-24">
          <Card className="p-4 sm:p-5">
            <h2 className="font-display text-xl font-bold text-ink">Aperçu</h2>
            <div style={previewVars} className="mt-3 rounded-card border border-line bg-background p-4 text-ink">
              <div className="relative overflow-hidden rounded-card bg-primary p-4 text-on-primary">
                {draft.ndop && <NdopBackdrop opacity={0.2} />}
                <div className="relative flex items-center gap-3">
                  <RestaurantMark logo={draft.logo || '🥘'} />
                  <div>
                    <p className="font-display text-lg font-bold leading-tight">
                      {name || 'Votre restaurant'}
                    </p>
                    <p className="text-[11px] opacity-80">Menu client · Table 3</p>
                  </div>
                </div>
                <div className="relative mt-4 flex items-center justify-between rounded-btn bg-surface px-3 py-2.5 text-primary">
                  <span className="text-xs font-bold">Poulet braisé</span>
                  <span className="text-sm font-extrabold">
                    {formatPrice(4500, restaurant?.currency || 'XOF')}
                  </span>
                </div>
                <div className="relative mt-2 flex items-center justify-between rounded-btn bg-secondary px-3 py-2 text-on-secondary">
                  <span className="text-xs font-bold">Total</span>
                  <span className="text-sm font-extrabold">
                    {formatPrice(9000, restaurant?.currency || 'XOF')}
                  </span>
                </div>
              </div>
              {draft.ndop && <NdopBand height="h-2" className="mt-3 rounded-full" />}
              <NdopDivider className="mt-4" />
              <p className="mt-3 text-center text-[11px] text-muted">
                Les motifs ndop s’adaptent automatiquement à la palette choisie.
              </p>
            </div>
          </Card>

          {saved && (
            <p role="status" className="rounded-card border border-success/30 bg-success/10 px-4 py-3 text-sm font-semibold text-success">
              Apparence enregistrée. Le menu client utilise la nouvelle palette.
            </p>
          )}
          {saveError && (
            <p role="alert" className="rounded-card border border-danger/30 bg-danger/10 px-4 py-3 text-sm font-semibold text-danger">
              {saveError}
            </p>
          )}
          {!canSave && (
            <p className="text-center text-[11px] font-medium text-danger">
              Enregistrement bloqué : le bouton principal doit atteindre un contraste d’au moins 4,5:1.
            </p>
          )}
          <div className="flex gap-2">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={() => applyPreset(PRESETS[0])}
              disabled={saving}
            >
              Palette Ndop
            </Button>
            <Button className="flex-1" onClick={handleSave} disabled={!canSave || saving}>
              {saving ? 'Enregistrement…' : 'Enregistrer'}
            </Button>
          </div>
        </div>
      </div>
    </StaffLayout>
  );
}
