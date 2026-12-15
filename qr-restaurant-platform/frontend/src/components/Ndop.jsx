import { useId } from 'react';

/**
 * Motifs inspirés du ndop bamiléké : losanges martelés, chevrons et pointillés,
 * dans la palette indigo / écru / blanc.
 */

function patternId(raw) {
  return `ndop-${raw.replace(/[^a-zA-Z0-9_-]/g, '')}`;
}

export function NdopBand({ tone = 'dark', className = '', height = 'h-4', tile = 32 }) {
  const id = patternId(useId());
  const background = tone === 'dark' ? 'var(--color-primary)' : 'var(--color-secondary)';
  const foreground = tone === 'dark' ? 'var(--color-on-primary)' : 'var(--color-on-secondary)';
  return (
    <div
      aria-hidden="true"
      className={`ndop-band w-full overflow-hidden ${height} ${className}`}
      style={{ backgroundColor: background, color: foreground }}
    >
      <svg width="100%" height="100%" role="presentation">
        <defs>
          <pattern id={id} width={tile} height="16" patternUnits="userSpaceOnUse">
            <path
              d={`M${tile / 2} 1 L${tile - 2} 8 L${tile / 2} 15 L2 8 Z`}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.2"
              opacity="0.82"
            />
            <path
              d={`M${tile / 2} 5 L${tile / 2 + 6} 8 L${tile / 2} 11 L${tile / 2 - 6} 8 Z`}
              fill="currentColor"
              opacity="0.88"
            />
            <circle cx="0" cy="8" r="1.1" fill="currentColor" opacity="0.7" />
            <circle cx={tile} cy="8" r="1.1" fill="currentColor" opacity="0.7" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${id})`} />
      </svg>
    </div>
  );
}

export function NdopBackdrop({ className = '', opacity = 0.16 }) {
  const id = patternId(useId());
  return (
    <div aria-hidden="true" className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}>
      <svg className="h-full w-full" style={{ opacity }} role="presentation">
        <defs>
          <pattern id={id} width="72" height="72" patternUnits="userSpaceOnUse">
            <path
              d="M36 4 L68 36 L36 68 L4 36 Z"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            />
            <path d="M36 22 L50 36 L36 50 L22 36 Z" fill="currentColor" opacity="0.55" />
            <path
              d="M0 18 L9 9 L18 18 L27 9 L36 18 L45 9 L54 18 L63 9 L72 18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              opacity="0.6"
            />
            <path
              d="M0 54 L9 63 L18 54 L27 63 L36 54 L45 63 L54 54 L63 63 L72 54"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              opacity="0.6"
            />
            <circle cx="0" cy="36" r="2.4" fill="currentColor" opacity="0.7" />
            <circle cx="72" cy="36" r="2.4" fill="currentColor" opacity="0.7" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${id})`} />
      </svg>
    </div>
  );
}

export function NdopEmblem({ className = '', size = 48 }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
    >
      <rect width="48" height="48" rx="13" fill="currentColor" />
      <path
        d="M24 7 L41 24 L24 41 L7 24 Z"
        fill="none"
        strokeWidth="2"
        style={{ stroke: 'var(--color-on-primary)' }}
      />
      <path
        d="M24 15 L33 24 L24 33 L15 24 Z"
        fill="none"
        strokeWidth="1.6"
        opacity="0.85"
        style={{ stroke: 'var(--color-on-primary)' }}
      />
      <path d="M24 20 L28 24 L24 28 L20 24 Z" style={{ fill: 'var(--color-on-primary)' }} />
      <circle cx="24" cy="4" r="1.4" style={{ fill: 'var(--color-on-primary)' }} />
      <circle cx="24" cy="44" r="1.4" style={{ fill: 'var(--color-on-primary)' }} />
    </svg>
  );
}

export function NdopDivider({ className = '' }) {
  return (
    <div aria-hidden="true" className={`flex items-center gap-3 text-primary ${className}`}>
      <span className="h-px flex-1 bg-line" />
      <svg width="72" height="16" viewBox="0 0 72 16" fill="none" className="shrink-0">
        <path d="M36 2 L46 8 L36 14 L26 8 Z" stroke="currentColor" strokeWidth="1.4" />
        <path d="M36 5.5 L40 8 L36 10.5 L32 8 Z" fill="currentColor" />
        <path d="M8 10 L14 4 L20 10 L26 4" stroke="currentColor" strokeWidth="1.4" opacity="0.65" />
        <path d="M46 4 L52 10 L58 4 L64 10" stroke="currentColor" strokeWidth="1.4" opacity="0.65" />
      </svg>
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}

export function RestaurantMark({ logo, className = '' }) {
  return (
    <span
      className={`relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-btn bg-primary text-xl text-on-primary ${className}`}
      aria-hidden="true"
    >
      <span
        className="absolute inset-1 rounded-[8px] border border-current opacity-30"
        style={{ clipPath: 'polygon(50% 0, 100% 50%, 50% 100%, 0 50%)' }}
      />
      <span className="relative">{logo || '🥘'}</span>
    </span>
  );
}
