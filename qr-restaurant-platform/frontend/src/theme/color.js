// Utilitaires couleur sans dépendance. Toutes les couleurs du thème proviennent
// de ces calculs, jamais de valeurs codées en dur dans les composants.

export const TEXT_COLOR = '#1B1F33';
export const WHITE = '#FFFFFF';

export function normalizeHex(hex) {
  if (typeof hex !== 'string') return null;
  let value = hex.trim();
  if (value.startsWith('#')) value = value.slice(1);
  if (value.length === 3) {
    value = value
      .split('')
      .map((c) => c + c)
      .join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(value)) return null;
  return `#${value.toUpperCase()}`;
}

export function hexToRgb(hex) {
  const clean = normalizeHex(hex);
  if (!clean) return { r: 0, g: 0, b: 0 };
  const int = parseInt(clean.slice(1), 16);
  return {
    r: (int >> 16) & 255,
    g: (int >> 8) & 255,
    b: int & 255,
  };
}

export function rgbToHex({ r, g, b }) {
  const toHex = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function channelToLinear(c) {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function luminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  return 0.2126 * channelToLinear(r) + 0.7152 * channelToLinear(g) + 0.0722 * channelToLinear(b);
}

export function contrastRatio(a, b) {
  const l1 = luminance(a);
  const l2 = luminance(b);
  const light = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (light + 0.05) / (dark + 0.05);
}

/** Assombrit une couleur d'un pourcentage (0 → 1). Utilisé pour le survol. */
export function darken(hex, amount = 0.08) {
  const { r, g, b } = hexToRgb(hex);
  const factor = 1 - amount;
  return rgbToHex({ r: r * factor, g: g * factor, b: b * factor });
}

/** Éclaircit une couleur d'un pourcentage (0 → 1). */
export function lighten(hex, amount = 0.1) {
  const clean = normalizeHex(hex);
  if (!clean) return hex;
  const { r, g, b } = hexToRgb(clean);
  return rgbToHex({
    r: r + (255 - r) * amount,
    g: g + (255 - g) * amount,
    b: b + (255 - b) * amount,
  });
}

/** Mélange linéaire de deux couleurs. t = 0 → a, t = 1 → b. */
export function mix(a, b, t = 0.5) {
  const c1 = hexToRgb(a);
  const c2 = hexToRgb(b);
  return rgbToHex({
    r: c1.r + (c2.r - c1.r) * t,
    g: c1.g + (c2.g - c1.g) * t,
    b: c1.b + (c2.b - c1.b) * t,
  });
}

/** Choisit le texte (encre ou blanc) offrant le meilleur contraste sur un fond. */
export function pickReadableText(background) {
  const withInk = contrastRatio(TEXT_COLOR, background);
  const withWhite = contrastRatio(WHITE, background);
  return withInk >= withWhite ? TEXT_COLOR : WHITE;
}

/** Meilleur ratio de contraste texte/fond atteignable sur une couleur donnée. */
export function bestTextContrast(background) {
  return Math.max(contrastRatio(TEXT_COLOR, background), contrastRatio(WHITE, background));
}

export function formatRatio(ratio) {
  return `${ratio.toFixed(1).replace('.', ',')}:1`;
}
