const { HttpError } = require('../middleware/errors');
const { asBool, asHexColor, asNumber, asString } = require('./validation');

const ALLOWED_KEYS = [
  'theme',
  'taxRate',
  'serviceFeeRate',
  'mobileMoneyFeeRate',
  'mobileMoneyEnabled',
  'cashEnabled',
  'receiptFooter',
];

function mergeSettings(current, patch) {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
    throw new HttpError(400, 'settings doit être un objet');
  }
  for (const key of Object.keys(patch)) {
    if (!ALLOWED_KEYS.includes(key)) throw new HttpError(400, `Paramètre inconnu : ${key}`);
  }

  const base = current && typeof current === 'object' ? current : {};
  const merged = { ...base };

  if (patch.theme !== undefined) {
    if (patch.theme === null || typeof patch.theme !== 'object' || Array.isArray(patch.theme)) {
      throw new HttpError(400, 'settings.theme doit être un objet');
    }
    const currentTheme = base.theme && typeof base.theme === 'object' ? base.theme : {};
    const allowedThemeKeys = ['primary', 'secondary', 'background', 'logo', 'ndop'];
    for (const key of Object.keys(patch.theme)) {
      if (!allowedThemeKeys.includes(key)) throw new HttpError(400, `Thème inconnu : ${key}`);
    }
    const theme = { ...currentTheme };
    for (const colorKey of ['primary', 'secondary', 'background']) {
      if (patch.theme[colorKey] !== undefined) {
        theme[colorKey] = asHexColor(patch.theme[colorKey], `theme.${colorKey}`);
      }
    }
    if (patch.theme.logo !== undefined) {
      theme.logo = asString(patch.theme.logo, 'theme.logo', { max: 12, required: false });
    }
    if (patch.theme.ndop !== undefined) {
      theme.ndop = asBool(patch.theme.ndop, 'theme.ndop');
    }
    merged.theme = theme;
  }

  for (const rateKey of ['taxRate', 'serviceFeeRate', 'mobileMoneyFeeRate']) {
    if (patch[rateKey] !== undefined) {
      merged[rateKey] = asNumber(patch[rateKey], rateKey, { min: 0, max: 1 });
    }
  }
  for (const boolKey of ['mobileMoneyEnabled', 'cashEnabled']) {
    if (patch[boolKey] !== undefined) {
      merged[boolKey] = asBool(patch[boolKey], boolKey);
    }
  }
  if (patch.receiptFooter !== undefined) {
    merged.receiptFooter = asString(patch.receiptFooter, 'receiptFooter', { max: 200, required: false }) || '';
  }

  return merged;
}

module.exports = { mergeSettings };
