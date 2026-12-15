process.env.NODE_ENV = 'test';
process.env.PORT = '0';
process.env.AUTO_MIGRATE = 'false';
process.env.SIMULATE_MM_DELAY_MS = '50';
process.env.SIMULATE_MM_OUTCOME = 'success';
process.env.PAYMENT_PROVIDER = 'simulate';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { httpServer, io, start } = require('../server');
const { pool, close } = require('../src/config/db');

let base;
let tableToken;
let productId;
let productOptionId;

async function api(method, path, { token, body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const contentType = res.headers.get('content-type') || '';
  let data = null;
  if (contentType.includes('application/json')) {
    data = await res.json();
  } else {
    data = await res.text();
  }
  return { status: res.status, data, headers: res.headers };
}

async function login(email, password) {
  const res = await api('POST', '/api/auth/login', { body: { email, password } });
  assert.equal(res.status, 200, `login ${email}`);
  return res.data.token;
}

async function waitForPath(token, check, timeoutMs = 4000) {
  const startAt = Date.now();
  let last;
  while (Date.now() - startAt < timeoutMs) {
    last = await api('GET', `/api/public/order/${token}`);
    if (check(last.data)) return last;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return last;
}

let tokens = {};

before(async () => {
  await start();
  base = `http://127.0.0.1:${httpServer.address().port}`;

  const tableResult = await pool.query(
    `SELECT t.qr_token FROM tables t JOIN restaurants r ON r.id = t.restaurant_id
     WHERE r.slug = 'ndop-saveurs' AND t.number = 1`
  );
  assert.equal(tableResult.rows.length, 1, 'seed requis : npm run db:seed');
  tableToken = tableResult.rows[0].qr_token;

  const productResult = await pool.query(
    `SELECT p.id, p.options FROM products p JOIN restaurants r ON r.id = p.restaurant_id
     WHERE r.slug = 'ndop-saveurs' AND p.available = TRUE AND jsonb_array_length(p.options) > 0
     LIMIT 1`
  );
  assert.equal(productResult.rows.length, 1);
  productId = productResult.rows[0].id;
  productOptionId = productResult.rows[0].options[0].id;

  tokens = {
    admin: await login('admin@ndop.local', 'Admin1234!'),
    manager: await login('gerant@ndop.local', 'Gerant1234!'),
    cook: await login('cuisine@ndop.local', 'Cuisine1234!'),
    cashier: await login('caisse@ndop.local', 'Caisse1234!'),
    server: await login('service@ndop.local', 'Service1234!'),
  };
});

after(async () => {
  io.close();
  await new Promise((resolve) => httpServer.close(resolve));
  await close();
});

test('santé de la base', async () => {
  const res = await api('GET', '/health');
  assert.equal(res.status, 200);
  assert.equal(res.data.db, 'ok');
});

test('inscription publique : le rôle admin est ignoré', async () => {
  const res = await api('POST', '/api/auth/register', {
    body: {
      email: `intrus-${Date.now()}@test.local`,
      password: 'Password123!',
      role: 'admin',
      restaurantId: '00000000-0000-4000-8000-000000000000',
      name: 'Intrus',
    },
  });
  assert.equal(res.status, 201);
  assert.equal(res.data.user.role, 'client');
  assert.equal(res.data.user.restaurantId, null);
});

test('menu public résolu par jeton QR, sans donnée de jeton', async () => {
  const res = await api('GET', `/api/public/table/${tableToken}`);
  assert.equal(res.status, 200);
  assert.equal(res.data.restaurant.name, 'Ndop & Saveurs');
  assert.ok(res.data.categories.length > 0);
  assert.equal(JSON.stringify(res.data).includes('qr_token'), false);
});

test('commande caisse : bloquée hors cuisine tant que le caissier n’a pas confirmé', async () => {
  const key = `test-cash-${Date.now()}`;
  const created = await api('POST', `/api/public/table/${tableToken}/orders`, {
    body: {
      paymentMethod: 'caisse',
      idempotencyKey: key,
      items: [{ productId, quantity: 2, options: [productOptionId], notes: 'Test' }],
    },
  });
  assert.equal(created.status, 201);
  assert.equal(created.data.order.status, 'attente_caisse');
  const orderId = created.data.order.id;

  const replay = await api('POST', `/api/public/table/${tableToken}/orders`, {
    body: {
      paymentMethod: 'caisse',
      idempotencyKey: key,
      items: [{ productId, quantity: 2, options: [productOptionId] }],
    },
  });
  assert.equal(replay.status, 200);
  assert.equal(replay.data.idempotent, true);
  assert.equal(replay.data.order.number, created.data.order.number);

  const kitchenBefore = await api('GET', '/api/orders?active=true', { token: tokens.cook });
  assert.equal(kitchenBefore.data.some((order) => order.id === orderId), false);

  const pending = await api('GET', '/api/cashier/pending', { token: tokens.cashier });
  assert.equal(pending.data.some((order) => order.id === orderId), true);

  const confirm = await api('POST', `/api/cashier/orders/${orderId}/confirm`, {
    token: tokens.cashier,
    body: { method: 'especes', reference: 'REC-TEST' },
  });
  assert.equal(confirm.status, 200);
  assert.equal(confirm.data.status, 'paye');

  const kitchenAfter = await api('GET', '/api/orders?active=true', { token: tokens.cook });
  assert.equal(kitchenAfter.data.some((order) => order.id === orderId), true);

  const tracking = await api('GET', `/api/public/order/${created.data.trackingToken}`);
  assert.equal(tracking.data.order.status, 'paye');
  assert.equal(typeof tracking.data.order.total, 'number');

  const receipt = await api('GET', `/api/public/order/${created.data.trackingToken}/receipt.pdf`);
  assert.equal(receipt.status, 200);
  assert.match(receipt.headers.get('content-type'), /application\/pdf/);
  assert.ok(receipt.data.startsWith('%PDF'));

  const secondConfirm = await api('POST', `/api/cashier/orders/${orderId}/confirm`, {
    token: tokens.cashier,
    body: { method: 'especes' },
  });
  assert.equal(secondConfirm.status, 409, 'pas de double confirmation');
});

test('commande : quantités invalides et produit indisponible refusés', async () => {
  const negative = await api('POST', `/api/public/table/${tableToken}/orders`, {
    body: { paymentMethod: 'caisse', items: [{ productId, quantity: -3 }] },
  });
  assert.equal(negative.status, 400);

  const price = await pool.query(
    `SELECT p.id, p.price FROM products p JOIN restaurants r ON r.id = p.restaurant_id
     WHERE r.slug = 'ndop-saveurs' AND p.available = TRUE LIMIT 1`
  );
  const target = price.rows[0];
  const toggle = await api('PATCH', `/api/menu/products/${target.id}/availability`, {
    token: tokens.cook,
    body: { available: false, reason: 'Test rupture' },
  });
  assert.equal(toggle.status, 200);
  const blocked = await api('POST', `/api/public/table/${tableToken}/orders`, {
    body: { paymentMethod: 'caisse', items: [{ productId: target.id, quantity: 1 }] },
  });
  assert.equal(blocked.status, 409);
  await api('PATCH', `/api/menu/products/${target.id}/availability`, {
    token: tokens.cook,
    body: { available: true, reason: 'Fin test' },
  });
});

test('Mobile Money : paiement simulé confirmé côté serveur puis envoyé en cuisine', async () => {
  const created = await api('POST', `/api/public/table/${tableToken}/orders`, {
    body: {
      paymentMethod: 'mobile_money',
      operator: 'mtn',
      phone: '07 00 00 00 00',
      items: [{ productId, quantity: 1 }],
    },
  });
  assert.equal(created.status, 201);
  assert.equal(created.data.order.status, 'attente_mm');

  const paid = await waitForPath(created.data.trackingToken, (data) => data.order.status === 'paye');
  assert.equal(paid.data.order.status, 'paye');
  assert.equal(paid.data.payment.status, 'confirme');

  const kitchen = await api('GET', '/api/orders?active=true', { token: tokens.cook });
  assert.equal(kitchen.data.some((order) => order.id === created.data.order.id), true);
});

test('isolation multi-restaurant et contrôle des rôles', async () => {
  const slug = `test-iso-${Date.now()}`;
  const createdRestaurant = await api('POST', '/api/restaurants', {
    token: tokens.admin,
    body: {
      name: 'Restaurant Test Iso',
      slug,
      manager: { email: `${slug}@test.local`, password: 'Manager1234!', name: 'Manager Test' },
    },
  });
  assert.equal(createdRestaurant.status, 201);

  const managerToken = await login(`${slug}@test.local`, 'Manager1234!');
  const myOrders = await api('GET', '/api/orders', { token: managerToken });
  assert.equal(myOrders.status, 200);
  assert.equal(myOrders.data.length, 0);

  const anyOrder = await pool.query(
    `SELECT o.id FROM orders o JOIN restaurants r ON r.id = o.restaurant_id WHERE r.slug = 'ndop-saveurs' LIMIT 1`
  );
  const foreign = await api('GET', `/api/orders/${anyOrder.rows[0].id}`, { token: managerToken });
  assert.equal(foreign.status, 404);

  const clientCannotStaff = await api('GET', '/api/orders', { token: tokens.cook });
  assert.equal(clientCannotStaff.status, 200);

  const cookCannotConfirm = await api('POST', '/api/cashier/orders/00000000-0000-4000-8000-000000000000/confirm', {
    token: tokens.cook,
    body: { method: 'especes' },
  });
  assert.equal(cookCannotConfirm.status, 403);

  const cashierCannotMenu = await api('POST', '/api/menu/categories', {
    token: tokens.cashier,
    body: { name: 'Interdit' },
  });
  assert.equal(cashierCannotMenu.status, 403);

  // Nettoyage (les journaux d'audit référencent encore l'utilisateur)
  await pool.query(
    'DELETE FROM audit_logs WHERE user_id = (SELECT id FROM users WHERE email = $1)',
    [`${slug}@test.local`]
  );
  await pool.query('DELETE FROM users WHERE email = $1', [`${slug}@test.local`]);
  await pool.query('DELETE FROM restaurants WHERE slug = $1', [slug]);
});

test('cuisine : transitions autorisées puis clôture', async () => {
  const created = await api('POST', `/api/public/table/${tableToken}/orders`, {
    body: { paymentMethod: 'caisse', items: [{ productId, quantity: 1 }] },
  });
  const orderId = created.data.order.id;
  await api('POST', `/api/cashier/orders/${orderId}/confirm`, {
    token: tokens.cashier,
    body: { method: 'especes' },
  });

  const startPrep = await api('PATCH', `/api/orders/${orderId}/status`, {
    token: tokens.cook,
    body: { status: 'en_preparation' },
  });
  assert.equal(startPrep.status, 200);
  assert.equal(startPrep.data.status, 'en_preparation');

  const skip = await api('PATCH', `/api/orders/${orderId}/status`, {
    token: tokens.cook,
    body: { status: 'servie' },
  });
  assert.equal(skip.status, 403);

  const ready = await api('PATCH', `/api/orders/${orderId}/status`, {
    token: tokens.cook,
    body: { status: 'prete' },
  });
  assert.equal(ready.status, 200);
  const served = await api('PATCH', `/api/orders/${orderId}/status`, {
    token: tokens.server,
    body: { status: 'servie' },
  });
  assert.equal(served.status, 200);
  const closed = await api('PATCH', `/api/orders/${orderId}/status`, {
    token: tokens.server,
    body: { status: 'cloturee' },
  });
  assert.equal(closed.status, 200);
});

test('rapports : synthèse, CSV et PDF accessibles au gérant uniquement', async () => {
  const summary = await api('GET', '/api/reports/summary', { token: tokens.manager });
  assert.equal(summary.status, 200);
  assert.ok(summary.data.totals.paidOrders >= 1);
  assert.ok(Array.isArray(summary.data.byMethod));

  const csv = await api('GET', '/api/reports/sales.csv', { token: tokens.manager });
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get('content-type'), /text\/csv/);

  const pdf = await api('GET', '/api/reports/summary.pdf', { token: tokens.manager });
  assert.equal(pdf.status, 200);
  assert.ok(pdf.data.startsWith('%PDF'));

  const cookForbidden = await api('GET', '/api/reports/summary', { token: tokens.cook });
  assert.equal(cookForbidden.status, 403);
});
