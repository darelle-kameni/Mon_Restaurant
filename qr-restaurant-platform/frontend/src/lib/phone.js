/** Retire tout caractère non numérique (les espaces et le « + » sont tolérés). */
export function normalizePhone(value = '') {
  return String(value).replace(/\D/g, '');
}

/** Numéro valide : 8 à 15 chiffres après normalisation. */
export function isValidPhone(value = '') {
  const digits = normalizePhone(value);
  return digits.length >= 8 && digits.length <= 15;
}

/** Affichage lisible par groupes de deux chiffres. */
export function formatPhone(value = '') {
  const digits = normalizePhone(value);
  if (!digits) return '—';
  return digits.replace(/(\d{2})(?=\d)/g, '$1 ').trim();
}
