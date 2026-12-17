const config = require('./src/config/env');
const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const path = require('path');
const fs = require('fs');
const { createServer } = require('http');
const { Server } = require('socket.io');
const { pool, runMigrations, close } = require('./src/config/db');
const { securityHeaders } = require('./src/middleware/security');
const { notFound, errorHandler } = require('./src/middleware/errors');
const paymentService = require('./src/services/paymentService');
const { registerBuiltinAdapters } = require('./src/services/adapters');

registerBuiltinAdapters();

const authRoutes = require('./src/routes/auth');
const restaurantRoutes = require('./src/routes/restaurants');
const staffRoutes = require('./src/routes/staff');
const zoneRoutes = require('./src/routes/zones');
const tableRoutes = require('./src/routes/tables');
const menuRoutes = require('./src/routes/menu');
const publicRoutes = require('./src/routes/public');
const orderRoutes = require('./src/routes/orders');
const cashierRoutes = require('./src/routes/cashier');
const cashSessionRoutes = require('./src/routes/cashSession');
const paymentCredentialsRoutes = require('./src/routes/paymentCredentials');
const paymentWebhookRoutes = require('./src/routes/paymentWebhook');
const dashboardRoutes = require('./src/routes/dashboard');
const reportRoutes = require('./src/routes/reports');

const app = express();
const httpServer = createServer(app);

const io = new Server(httpServer, {
  cors: {
    origin: config.corsOrigins,
    methods: ['GET', 'POST'],
  },
});

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(securityHeaders);
app.use(
  cors({
    origin: config.corsOrigins,
  })
);
app.use(
  express.json({
    limit: '200kb',
    // Capture le corps brut pour la vérification HMAC des webhooks de paiement.
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
  })
);

app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', db: 'ok', timestamp: new Date().toISOString() });
  } catch (err) {
    res.status(503).json({ status: 'error', db: 'unavailable' });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/restaurants', restaurantRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/zones', zoneRoutes);
app.use('/api/tables', tableRoutes);
app.use('/api/menu', menuRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/cashier', cashierRoutes);
app.use('/api/cash-sessions', cashSessionRoutes);
app.use('/api/payment-credentials', paymentCredentialsRoutes);
app.use('/api/payments/webhook', paymentWebhookRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/reports', reportRoutes);

// Sert le frontend buildé (production). En développement, le frontend tourne sur Vite.
const frontendDist = path.join(__dirname, '..', 'frontend', 'dist');
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(frontendDist, 'index.html'));
  });
}

app.use(notFound);
app.use(errorHandler);

// ---------------------------------------------------------------------------
// Temps réel : authentification obligatoire, rooms déduites du compte en base.
// ---------------------------------------------------------------------------
io.use(async (socket, next) => {
  try {
    const token =
      socket.handshake.auth?.token ||
      (socket.handshake.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!token) return next(new Error('Authentification requise'));
    const decoded = jwt.verify(token, config.jwtSecret);
    const result = await pool.query(
      `SELECT u.id, u.role, u.restaurant_id, u.active, r.active AS restaurant_active
       FROM users u LEFT JOIN restaurants r ON r.id = u.restaurant_id
       WHERE u.id = $1`,
      [decoded.sub]
    );
    const user = result.rows[0];
    if (!user || !user.active) return next(new Error('Compte inactif'));
    if (!user.restaurant_id || user.restaurant_active === false) {
      return next(new Error('Espace restaurant requis'));
    }
    if (!['manager', 'cook', 'server', 'cashier'].includes(user.role)) {
      return next(new Error('Accès temps réel refusé'));
    }
    socket.user = user;
    return next();
  } catch (err) {
    return next(new Error('Session invalide'));
  }
});

const ROLE_ROOM = {
  manager: 'managers',
  cook: 'kitchen',
  server: 'service',
  cashier: 'cashier',
};

io.on('connection', (socket) => {
  const room = ROLE_ROOM[socket.user.role];
  if (room) {
    socket.join(`restaurant:${socket.user.restaurant_id}:${room}`);
  }
  socket.emit('connected', { role: socket.user.role });
});

app.set('io', io);
paymentService.setIo(io);

async function start() {
  if (config.autoMigrate) {
    await runMigrations();
  }
  await new Promise((resolve) => {
    httpServer.listen(config.port, resolve);
  });
  console.log(`Serveur démarré sur http://localhost:${config.port} (${config.nodeEnv})`);
}

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Arrêt (${signal})...`);
  io.close();
  await new Promise((resolve) => httpServer.close(resolve));
  await close();
  process.exit(0);
}

if (require.main === module) {
  start().catch((err) => {
    console.error('Erreur de démarrage:', err);
    process.exit(1);
  });
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

module.exports = { app, httpServer, io, start };
