const NDOP_THEME = Object.freeze({
  primary: '#1F2D5F',
  secondary: '#E9E1CF',
  background: '#F6F2E9',
  logo: '🥘',
  ndop: true,
});

const DEFAULT_SETTINGS = Object.freeze({
  theme: NDOP_THEME,
  taxRate: 0,
  serviceFeeRate: 0,
  mobileMoneyFeeRate: 0,
  mobileMoneyEnabled: true,
  cashEnabled: true,
  receiptFooter: '',
});

module.exports = { DEFAULT_SETTINGS, NDOP_THEME };
