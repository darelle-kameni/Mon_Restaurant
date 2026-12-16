import { Button } from './ui';
import { formatPrice } from '../lib/format';
import { useTranslation } from '../i18n/I18nProvider';

export default function CartBar({ count = 0, subtotal = 0, currency = 'XOF', onOpen }) {
  const { t } = useTranslation();
  if (!count) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40">
      <div className="pointer-events-auto mx-auto w-full max-w-3xl px-3 pb-3 pb-safe">
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-primary p-2.5 pl-4 text-on-primary shadow-bar">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] opacity-80">
              {count} {t('components.cartBar.items')}
            </p>
            <p className="truncate text-lg font-extrabold leading-tight">
              {formatPrice(subtotal, currency)}
            </p>
          </div>
          <Button variant="inverse" size="md" onClick={onOpen} className="shrink-0">
            {t('components.cartBar.viewCart')} <span aria-hidden="true">→</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
