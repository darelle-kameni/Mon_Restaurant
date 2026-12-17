const express = require('express');
const {
  register,
  login,
  me,
  requestCode,
  verifyCode,
  googleAuth,
  googleCallback,
} = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errors');
const { rateLimit } = require('../middleware/security');
const config = require('../config/env');

const router = express.Router();

router.post(
  '/register',
  rateLimit({ windowMs: 15 * 60 * 1000, max: 20 }),
  asyncHandler(register)
);
router.post(
  '/login',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: config.loginRateLimitMax,
    message: 'Trop de tentatives de connexion',
  }),
  asyncHandler(login)
);

// Connexion sans mot de passe (code envoyé par email).
router.post(
  '/request-code',
  rateLimit({ windowMs: 15 * 60 * 1000, max: 20, message: 'Trop de demandes de code' }),
  asyncHandler(requestCode)
);
router.post(
  '/verify-code',
  rateLimit({ windowMs: 15 * 60 * 1000, max: 20, message: 'Trop de tentatives' }),
  asyncHandler(verifyCode)
);

// Connexion Google (OAuth2).
router.get('/google', asyncHandler(googleAuth));
router.get('/google/callback', asyncHandler(googleCallback));

router.get('/me', authenticate, asyncHandler(me));

module.exports = router;
