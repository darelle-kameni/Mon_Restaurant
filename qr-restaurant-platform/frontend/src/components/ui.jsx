import { useEffect } from 'react';

const BUTTON_VARIANTS = {
  primary: 'bg-primary text-on-primary hover:bg-primary-hover shadow-soft',
  secondary: 'border border-line bg-surface text-ink hover:bg-background',
  outline: 'border border-primary bg-transparent text-primary hover:bg-secondary/60',
  inverse: 'bg-surface text-primary hover:bg-secondary',
  ghost: 'bg-transparent text-primary hover:bg-secondary/60',
  danger: 'bg-danger text-white hover:bg-danger/90',
};

const BUTTON_SIZES = {
  sm: 'min-h-[40px] px-3 text-xs',
  md: 'min-h-[46px] px-4 text-sm',
  lg: 'min-h-[52px] px-5 text-base',
};

export function Button({
  as: Component = 'button',
  variant = 'primary',
  size = 'md',
  type = 'button',
  className = '',
  children,
  ...props
}) {
  return (
    <Component
      type={Component === 'button' ? type : undefined}
      className={`inline-flex items-center justify-center gap-2 rounded-btn font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 ${BUTTON_VARIANTS[variant] || BUTTON_VARIANTS.primary} ${BUTTON_SIZES[size] || BUTTON_SIZES.md} ${className}`}
      {...props}
    >
      {children}
    </Component>
  );
}

export function Card({ className = '', children, ...props }) {
  return (
    <section
      className={`rounded-card border border-line bg-surface shadow-soft ${className}`}
      {...props}
    >
      {children}
    </section>
  );
}

const BADGE_TONES = {
  neutral: 'bg-background text-muted border-line',
  primary: 'bg-primary/10 text-primary border-primary/20',
  success: 'bg-success/10 text-success border-success/20',
  warning: 'bg-secondary text-on-secondary border-secondary-border',
  danger: 'bg-danger/10 text-danger border-danger/20',
  dark: 'bg-primary text-on-primary border-primary',
};

export function Badge({ tone = 'neutral', className = '', children }) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-bold ${BADGE_TONES[tone] || BADGE_TONES.neutral} ${className}`}
    >
      {children}
    </span>
  );
}

export function Spinner({ label = 'Chargement…', className = '' }) {
  return (
    <div role="status" className={`flex items-center justify-center gap-3 py-10 text-sm text-muted ${className}`}>
      <span className="h-6 w-6 animate-spin rounded-full border-2 border-line border-t-primary" />
      <span>{label}</span>
    </div>
  );
}

export function FullPageLoader({ label = 'Chargement…' }) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-6">
      <Spinner label={label} />
    </div>
  );
}

export function EmptyState({ icon = '◇', title, text, action }) {
  return (
    <div className="rounded-card border border-dashed border-line bg-surface/70 px-6 py-12 text-center">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-secondary text-2xl text-on-secondary">
        <span aria-hidden="true">{icon}</span>
      </div>
      <h3 className="mt-4 text-base font-extrabold text-ink">{title}</h3>
      {text && <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{text}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export function Field({ label, hint, error, children, className = '' }) {
  return (
    <label className={`block ${className}`}>
      {label && <span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-muted">{label}</span>}
      {children}
      {hint && !error && <span className="mt-1 block text-[11px] text-muted">{hint}</span>}
      {error && (
        <span role="alert" className="mt-1 block text-[11px] font-semibold text-danger">
          {error}
        </span>
      )}
    </label>
  );
}

export function Input({ className = '', ...props }) {
  return (
    <input
      className={`min-h-[48px] w-full rounded-btn border border-line bg-surface px-3 text-base text-ink placeholder:text-muted outline-none transition-colors focus:border-primary ${className}`}
      {...props}
    />
  );
}

export function Textarea({ className = '', rows = 3, ...props }) {
  return (
    <textarea
      rows={rows}
      className={`w-full rounded-btn border border-line bg-surface px-3 py-2.5 text-base text-ink placeholder:text-muted outline-none transition-colors focus:border-primary ${className}`}
      {...props}
    />
  );
}

export function Select({ className = '', children, ...props }) {
  return (
    <select
      className={`min-h-[48px] w-full rounded-btn border border-line bg-surface px-3 text-base text-ink outline-none transition-colors focus:border-primary ${className}`}
      {...props}
    >
      {children}
    </select>
  );
}

export function Modal({ open, onClose, title, children, footer, maxWidth = 'max-w-lg' }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <button
        type="button"
        aria-label="Fermer la fenêtre"
        className="absolute inset-0 cursor-default bg-ink/45 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border border-line bg-surface shadow-xl sm:rounded-card ${maxWidth}`}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-surface px-5 py-4">
          <h2 className="font-display text-lg font-bold text-ink">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-line text-lg text-muted hover:bg-background"
          >
            ×
          </button>
        </div>
        <div className="px-5 py-4">{children}</div>
        {footer && <div className="sticky bottom-0 border-t border-line bg-surface px-5 py-4">{footer}</div>}
      </div>
    </div>
  );
}

export function Toggle({ checked, onChange, label, disabled = false }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors disabled:opacity-50 ${
        checked ? 'border-primary bg-primary' : 'border-line bg-background'
      }`}
    >
      <span
        className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}
