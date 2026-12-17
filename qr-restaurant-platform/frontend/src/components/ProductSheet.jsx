import { useEffect, useMemo, useState } from 'react';
import { Button, Field, Modal, Textarea } from './ui';
import { formatPrice } from '../lib/format';
import { FOOD_PLACEHOLDER } from '../lib/images';
import { useTranslation } from '../i18n/I18nProvider';

function QuantityControl({ value, onChange }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center rounded-full border border-line bg-background p-1">
      <button
        type="button"
        onClick={() => onChange(Math.max(1, value - 1))}
        aria-label={t('components.productSheet.decrease')}
        className="flex h-12 w-12 items-center justify-center rounded-full text-2xl font-bold text-primary"
      >
        −
      </button>
      <span className="min-w-8 text-center text-base font-bold text-ink">{value}</span>
      <button
        type="button"
        onClick={() => onChange(Math.min(20, value + 1))}
        aria-label={t('components.productSheet.increase')}
        className="flex h-12 w-12 items-center justify-center rounded-full text-2xl font-bold text-primary"
      >
        +
      </button>
    </div>
  );
}

export default function ProductSheet({ product, currency = 'XOF', onClose, onAdd }) {
  const { t } = useTranslation();
  const [quantity, setQuantity] = useState(1);
  const [selectedOptionIds, setSelectedOptionIds] = useState([]);
  const [selectedVariantId, setSelectedVariantId] = useState(null);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    setQuantity(1);
    setSelectedOptionIds([]);
    setSelectedVariantId(null);
    setNotes('');
  }, [product?.id]);

  const options = product?.options || [];
  const variants = product?.variants || [];
  const selectedVariant = variants.find((variant) => variant.id === selectedVariantId) || null;
  const selectedOptions = useMemo(
    () => options.filter((option) => selectedOptionIds.includes(option.id)),
    [options, selectedOptionIds]
  );
  const basePrice = selectedVariant ? Number(selectedVariant.price) : Number(product?.price || 0);
  const unitPrice =
    basePrice +
    selectedOptions.reduce((sum, option) => sum + Number(option.price || 0), 0);
  const total = unitPrice * quantity;
  const canAdd = variants.length === 0 || selectedVariantId !== null;

  if (!product) return null;

  const toggleOption = (optionId) => {
    setSelectedOptionIds((prev) =>
      prev.includes(optionId) ? prev.filter((id) => id !== optionId) : [...prev, optionId]
    );
  };

  return (
    <Modal
      open={Boolean(product)}
      onClose={onClose}
      title={product.name}
      footer={
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{t('common.total')}</p>
            <p className="text-xl font-extrabold text-ink">{formatPrice(total, currency)}</p>
          </div>
          <Button
            size="lg"
            onClick={() => {
              onAdd?.(product, quantity, selectedOptions, notes.trim(), selectedVariant);
              onClose?.();
            }}
            className="min-w-[170px]"
            disabled={!canAdd}
          >
            {t('components.productSheet.addToCart')}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <img
          src={product.photoUrl || FOOD_PLACEHOLDER}
          alt={product.name}
          className="aspect-[16/9] w-full rounded-card bg-secondary object-cover"
        />
        {product.description && <p className="text-sm leading-relaxed text-muted">{product.description}</p>}

        {variants.length > 0 && (
          <fieldset>
            <legend className="text-xs font-bold uppercase tracking-wide text-muted">
              {t('components.productSheet.variants')}
            </legend>
            <div className="mt-2 space-y-2">
              {variants.map((variant) => {
                const checked = selectedVariantId === variant.id;
                return (
                  <label
                    key={variant.id}
                    className={`flex min-h-[48px] cursor-pointer items-center justify-between gap-3 rounded-btn border px-3 py-2 text-sm transition-colors ${
                      checked ? 'border-primary bg-secondary/50' : 'border-line bg-surface'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="radio"
                        name={`variant-${product.id}`}
                        className="h-5 w-5 accent-[var(--color-primary)]"
                        checked={checked}
                        onChange={() => setSelectedVariantId(variant.id)}
                      />
                      <span className="font-semibold text-ink">{variant.name}</span>
                    </span>
                    <span className="text-xs font-bold text-muted">
                      {formatPrice(variant.price, currency)}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}

        {options.length > 0 && (
          <fieldset>
            <legend className="text-xs font-bold uppercase tracking-wide text-muted">
              {t('components.productSheet.options')}
            </legend>
            <div className="mt-2 space-y-2">
              {options.map((option) => {
                const checked = selectedOptionIds.includes(option.id);
                return (
                  <label
                    key={option.id}
                    className={`flex min-h-[48px] cursor-pointer items-center justify-between gap-3 rounded-btn border px-3 py-2 text-sm transition-colors ${
                      checked ? 'border-primary bg-secondary/50' : 'border-line bg-surface'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        className="h-5 w-5 accent-[var(--color-primary)]"
                        checked={checked}
                        onChange={() => toggleOption(option.id)}
                      />
                      <span className="font-semibold text-ink">{option.name}</span>
                    </span>
                    <span className="text-xs font-bold text-muted">
                      {Number(option.price) > 0 ? `+ ${formatPrice(option.price, currency)}` : t('components.productSheet.included')}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}

        <Field label={t('components.productSheet.notesLabel')} hint={t('components.productSheet.notesHint')}>
          <Textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={300}
            placeholder="Ex : sans piment, bien cuit…"
          />
        </Field>

        <div className="flex items-center justify-between gap-3 rounded-card border border-line bg-background p-3">
          <span className="text-sm font-bold text-ink">{t('components.productSheet.quantity')}</span>
          <QuantityControl value={quantity} onChange={setQuantity} />
        </div>
      </div>
    </Modal>
  );
}
