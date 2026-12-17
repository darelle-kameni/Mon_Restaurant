require('dotenv').config();

const isProduction = process.env.NODE_ENV === 'production';

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Variable d'environnement manquante : ${name}`);
  }
  return value;
}

const jwtSecret = requireEnv('JWT_SECRET');
if (isProduction && (jwtSecret === 'change_me_in_production' || jwtSecret.length < 32)) {
  throw new Error('JWT_SECRET doit être une chaîne aléatoire d’au moins 32 caractères en production');
}

const paymentProvider = process.env.PAYMENT_PROVIDER || 'simulate';
if (isProduction && paymentProvider === 'simulate') {
  throw new Error(
    'PAYMENT_PROVIDER=simulate est interdit en production : configurez un prestataire réel.'
  );
}

const corsOrigins = (process.env.CORS_ORIGINS || process.env.FRONTEND_URL || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

module.exports = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction,
  port: process.env.PORT !== undefined && process.env.PORT !== '' ? Number(process.env.PORT) : 4100,
  databaseUrl: requireEnv('DATABASE_URL'),
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  publicAppUrl: process.env.PUBLIC_APP_URL || process.env.FRONTEND_URL || 'http://localhost:5173',
  paymentProvider,
  simulateDelayMs: Number(process.env.SIMULATE_MM_DELAY_MS || 2500),
  simulateOutcome: process.env.SIMULATE_MM_OUTCOME || 'success',
  autoMigrate: (process.env.AUTO_MIGRATE || 'true') !== 'false',
  corsOrigins,
  loginRateLimitMax: Number(process.env.LOGIN_RATE_LIMIT_MAX) || (isProduction ? 10 : 200),

  // Envoi d'email (codes d'authentification).
  smtpHost: process.env.SMTP_HOST || '',
  smtpPort: Number(process.env.SMTP_PORT || 587),
  smtpSecure: (process.env.SMTP_SECURE || 'false') === 'true',
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',
  emailFrom: process.env.EMAIL_FROM || process.env.SMTP_USER || '',
  otpExpiresMin: Number(process.env.OTP_EXPIRES_MIN || 10),

  // Connexion Google (OAuth2).
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  googleCallbackUrl: process.env.GOOGLE_CALLBACK_URL || '',
};
