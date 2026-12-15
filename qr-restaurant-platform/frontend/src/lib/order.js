function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

/** Même calcul que le serveur : le prix final est toujours recalculé côté serveur. */
export function computeOrderTotals({ subtotal, settings = {}, paymentMethod }) {
  const base = Number(subtotal) || 0;
  const taxRate = Number(settings.taxRate || 0);
  const serviceRate = Number(settings.serviceFeeRate || 0);
  const mobileFeeRate = Number(settings.mobileMoneyFeeRate || 0);
  const tax = round2(base * taxRate);
  const serviceFee = round2(base * serviceRate);
  const paymentFee = paymentMethod === 'mobile_money' ? round2(base * mobileFeeRate) : 0;
  return {
    tax,
    serviceFee,
    paymentFee,
    total: round2(base + tax + serviceFee + paymentFee),
  };
}

export function makeIdempotencyKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return `order-${crypto.randomUUID()}`;
  return `order-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** Extrait le jeton de table depuis un QR (URL /menu/<jeton>) ou une saisie libre. */
export function extractTableToken(input) {
  const text = String(input || '').trim();
  if (!text) return null;
  if (/^https?:\/\//i.test(text)) {
    try {
      const url = new URL(text);
      const match = url.pathname.match(/\/menu\/([^/?#]+)/i);
      if (match) return decodeURIComponent(match[1]);
    } catch {
      /* continue */
    }
  }
  const inUrl = text.match(/\/menu\/([A-Za-z0-9_-]{8,})/);
  if (inUrl) return inUrl[1];
  if (/^[A-Za-z0-9_-]{8,}$/.test(text)) return text;
  return null;
}
