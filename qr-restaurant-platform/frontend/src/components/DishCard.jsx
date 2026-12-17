import { Badge } from './ui';
import { formatPrice } from '../lib/format';
import { FOOD_PLACEHOLDER } from '../lib/images';
import { useTranslation } from '../i18n/I18nProvider';

export default function DishCard({
  product,
  quantity = 0,
  currency = 'XOF',
  onAdd,
  onOpen,
  onDecProduct,
}) {
  const { t } = useTranslation();
  const available = product.available !== false;
  const hasOptions = (product.options || []).length > 0;
  const variants = product.variants || [];
  const hasVariants = variants.length > 0;
  const needsChoice = hasOptions || hasVariants;
  const minVariantPrice = hasVariants
    ? Math.min(...variants.map((variant) => Number(variant.price)))
    : null;

  const open = () => {
    if (available) onOpen?.(product);
  };

  return (
    <article
      className={`group flex flex-col overflow-hidden rounded-card border bg-surface shadow-soft transition-all duration-200 ${
        available ? 'border-line hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md' : 'border-line'
      }`}
    >
      <button type="button" onClick={open} className="relative block text-left" aria-label={t('components.dishCard.view', { name: product.name })}>
        <img
          src={product.photoUrl || FOOD_PLACEHOLDER}
          alt=""
          loading="lazy"
          className={`aspect-[4/3] w-full bg-secondary object-cover transition-transform duration-300 ${
            available ? 'group-hover:scale-[1.03]' : 'grayscale'
          }`}
        />
        {!available && (
          <span className="absolute left-2 top-2">
            <Badge tone="dark">{t('menu.unavailable')}</Badge>
          </span>
        )}
        {available && hasOptions && (
          <span className="absolute left-2 top-2">
            <Badge tone="primary" className="bg-surface/90 backdrop-blur">
              {t('components.dishCard.options')}
            </Badge>
          </span>
        )}
      </button>

      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <button type="button" onClick={open} className="text-left">
          <h3 className="line-clamp-2 text-sm font-bold leading-snug text-ink">{product.name}</h3>
        </button>
        {product.description && (
          <p className="line-clamp-2 text-xs leading-relaxed text-muted">{product.description}</p>
        )}
        <div className="mt-auto flex items-center justify-between gap-2 pt-1.5">
          <span className="text-sm font-extrabold text-ink">
            {hasVariants && minVariantPrice !== null
              ? `${t('components.dishCard.from')} ${formatPrice(minVariantPrice, currency)}`
              : formatPrice(product.price, currency)}
          </span>
          {available ? (
            quantity > 0 ? (
              <div className="flex items-center rounded-full border border-line bg-background p-0.5">
                <button
                  type="button"
                  onClick={() => onDecProduct?.(product)}
                  aria-label={t('components.dishCard.remove', { name: product.name })}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-lg font-bold text-primary"
                >
                  −
                </button>
                <span className="min-w-6 text-center text-sm font-bold text-ink">{quantity}</span>
                <button
                  type="button"
                  onClick={() => (needsChoice ? onOpen?.(product) : onAdd?.(product))}
                  aria-label={t('components.dishCard.addOne', { name: product.name })}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-lg font-bold text-primary"
                >
                  +
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => (needsChoice ? onOpen?.(product) : onAdd?.(product))}
                aria-label={t('components.dishCard.add', { name: product.name })}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-primary text-xl font-bold text-on-primary transition-colors hover:bg-primary-hover"
              >
                +
              </button>
            )
          ) : (
            <Badge>{t('menu.unavailable')}</Badge>
          )}
        </div>
      </div>
    </article>
  );
}
