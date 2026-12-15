/**
 * Jeu de données de démonstration (idempotent).
 * Usage : npm run db:seed
 */
const bcrypt = require('bcryptjs');
const { pool, runMigrations, close } = require('../src/config/db');
const { DEFAULT_SETTINGS, NDOP_THEME } = require('../src/config/defaultSettings');
const { generateQrToken, buildTableQrUrl } = require('../src/utils/qrGenerator');
const { ROUNDS } = require('../src/controllers/authController');

const ACCOUNTS = {
  admin: { email: 'admin@ndop.local', password: 'Admin1234!', name: 'Admin plateforme', role: 'admin' },
  manager: { email: 'gerant@ndop.local', password: 'Gerant1234!', name: 'Gérant Ndop', role: 'manager' },
  cook: { email: 'cuisine@ndop.local', password: 'Cuisine1234!', name: 'Cuisinier', role: 'cook' },
  cashier: { email: 'caisse@ndop.local', password: 'Caisse1234!', name: 'Caissier', role: 'cashier' },
  server: { email: 'service@ndop.local', password: 'Service1234!', name: 'Serveur', role: 'server' },
};

const MENU = [
  {
    category: 'Entrées',
    products: [
      { name: 'Salade César', description: 'Poulet, parmesan, croûtons', price: 3000, photo: 'https://images.unsplash.com/photo-1546793665-c74683f339c1?w=640&auto=format&fit=crop&q=70' },
      { name: 'Soupe du jour', description: 'Légumes de saison', price: 2000, photo: 'https://images.unsplash.com/photo-1547592166-23ac45744acd?w=640&auto=format&fit=crop&q=70' },
      { name: 'Nems croustillants', description: 'Sauce aigre-douce', price: 2500, photo: 'https://images.unsplash.com/photo-1534422298391-e4f8c172dddb?w=640&auto=format&fit=crop&q=70' },
    ],
  },
  {
    category: 'Plats',
    products: [
      {
        name: 'Poulet braisé',
        description: 'Poulet braisé, attiéké et sauce piment',
        price: 4500,
        photo: 'https://images.unsplash.com/photo-1598515214211-89d3c73ae83b?w=640&auto=format&fit=crop&q=70',
        options: [
          { name: 'Plantain mûr', price: 500 },
          { name: 'Attiéké', price: 0 },
          { name: 'Sauce piment', price: 0 },
        ],
      },
      {
        name: 'Poisson grillé',
        description: 'Poisson grillé, plantain mûr et tomates',
        price: 5000,
        photo: 'https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?w=640&auto=format&fit=crop&q=70',
        options: [
          { name: 'Alloco', price: 500 },
          { name: 'Attiéké', price: 0 },
        ],
      },
      {
        name: 'Burger maison',
        description: 'Bœuf, cheddar, frites',
        price: 5500,
        photo: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=640&auto=format&fit=crop&q=70',
        options: [
          { name: 'Double fromage', price: 300 },
          { name: 'Frites en plus', price: 500 },
        ],
      },
      { name: 'Pâtes crémeuses', description: 'Poulet, champignons, parmesan', price: 4000, photo: 'https://images.unsplash.com/photo-1473093295043-cdd812d0e601?w=640&auto=format&fit=crop&q=70' },
    ],
  },
  {
    category: 'Desserts',
    products: [
      { name: 'Tiramisu', description: 'Café, mascarpone, cacao', price: 2500, photo: 'https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?w=640&auto=format&fit=crop&q=70' },
      { name: 'Moelleux au chocolat', description: 'Cœur fondant, glace vanille', price: 3000, photo: 'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?w=640&auto=format&fit=crop&q=70' },
      { name: 'Salade de fruits', description: 'Fruits frais de saison', price: 2000, photo: 'https://images.unsplash.com/photo-1490474418585-ba9bad8fd0ea?w=640&auto=format&fit=crop&q=70' },
    ],
  },
  {
    category: 'Boissons',
    products: [
      { name: 'Jus de bissap', description: 'Fait maison, bien frais', price: 1500, photo: 'https://images.unsplash.com/photo-1544145945-f90425340c7e?w=640&auto=format&fit=crop&q=70' },
      { name: 'Smoothie mangue', description: 'Mangue, banane, lait', price: 2000, photo: 'https://images.unsplash.com/photo-1525385133512-2f3bdd039054?w=640&auto=format&fit=crop&q=70' },
      { name: 'Café gourmand', description: 'Espresso et mignardises', price: 1800, photo: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=640&auto=format&fit=crop&q=70' },
    ],
  },
];

async function upsertUser(account, restaurantId = null) {
  const existing = await pool.query('SELECT id FROM users WHERE lower(email) = $1', [account.email]);
  if (existing.rows.length > 0) return existing.rows[0].id;
  const hash = await bcrypt.hash(account.password, ROUNDS);
  const result = await pool.query(
    `INSERT INTO users (email, password_hash, role, restaurant_id, name)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [account.email, hash, account.role, restaurantId, account.name]
  );
  return result.rows[0].id;
}

async function main() {
  await runMigrations();

  const adminId = await upsertUser(ACCOUNTS.admin);
  console.log(`Admin plateforme : ${ACCOUNTS.admin.email} / ${ACCOUNTS.admin.password}`);

  let restaurantResult = await pool.query('SELECT * FROM restaurants WHERE slug = $1', ['ndop-saveurs']);
  let restaurant = restaurantResult.rows[0];
  if (!restaurant) {
    const settings = {
      ...JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
      theme: { ...NDOP_THEME },
      mobileMoneyFeeRate: 0,
      taxRate: 0,
      serviceFeeRate: 0,
      receiptFooter: 'Ndop & Saveurs — merci de votre visite',
    };
    const inserted = await pool.query(
      `INSERT INTO restaurants (name, slug, phone, currency, timezone, settings, active)
       VALUES ($1, $2, $3, 'XOF', 'Africa/Abidjan', $4, TRUE) RETURNING *`,
      ['Ndop & Saveurs', 'ndop-saveurs', '+225 07 00 00 00', JSON.stringify(settings)]
    );
    restaurant = inserted.rows[0];
    await pool.query(
      `INSERT INTO audit_logs (restaurant_id, user_id, action, entity_type, entity_id, details)
       VALUES ($1, $2, 'seed.restaurant', 'restaurant', $1, $3)`,
      [restaurant.id, adminId, JSON.stringify({ slug: restaurant.slug })]
    );
  }

  for (const key of ['manager', 'cook', 'cashier', 'server']) {
    await upsertUser(ACCOUNTS[key], restaurant.id);
    console.log(`Compte ${key} : ${ACCOUNTS[key].email} / ${ACCOUNTS[key].password}`);
  }

  // Zones et tables
  const zones = [
    { name: 'Salle', tables: [1, 2, 3, 4, 5, 6] },
    { name: 'Terrasse', tables: [7, 8] },
  ];
  for (const zoneDef of zones) {
    let zoneId;
    const zoneExisting = await pool.query(
      'SELECT id FROM zones WHERE restaurant_id = $1 AND name = $2',
      [restaurant.id, zoneDef.name]
    );
    if (zoneExisting.rows.length > 0) {
      zoneId = zoneExisting.rows[0].id;
    } else {
      const created = await pool.query(
        'INSERT INTO zones (restaurant_id, name) VALUES ($1, $2) RETURNING id',
        [restaurant.id, zoneDef.name]
      );
      zoneId = created.rows[0].id;
    }
    for (const number of zoneDef.tables) {
      const existing = await pool.query(
        'SELECT id, qr_token FROM tables WHERE restaurant_id = $1 AND number = $2',
        [restaurant.id, number]
      );
      if (existing.rows.length > 0) {
        console.log(`Table ${number} : ${buildTableQrUrl(existing.rows[0].qr_token)}`);
        continue;
      }
      const token = generateQrToken();
      await pool.query(
        'INSERT INTO tables (restaurant_id, zone_id, number, qr_token) VALUES ($1, $2, $3, $4)',
        [restaurant.id, zoneId, number, token]
      );
      console.log(`Table ${number} : ${buildTableQrUrl(token)}`);
    }
  }

  // Menu
  const existingCategories = await pool.query(
    'SELECT count(*)::int AS count FROM categories WHERE restaurant_id = $1',
    [restaurant.id]
  );
  if (existingCategories.rows[0].count === 0) {
    for (const [categoryIndex, categoryDef] of MENU.entries()) {
      const category = await pool.query(
        'INSERT INTO categories (restaurant_id, name, position) VALUES ($1, $2, $3) RETURNING id',
        [restaurant.id, categoryDef.category, categoryIndex]
      );
      for (const [productIndex, product] of categoryDef.products.entries()) {
        const options = (product.options || []).map((option) => ({
          id: require('crypto').randomUUID(),
          ...option,
        }));
        await pool.query(
          `INSERT INTO products (restaurant_id, category_id, name, description, price, available, photo_url, options, position)
           VALUES ($1, $2, $3, $4, $5, TRUE, $6, $7::jsonb, $8)`,
          [
            restaurant.id,
            category.rows[0].id,
            product.name,
            product.description,
            product.price,
            product.photo,
            JSON.stringify(options),
            productIndex,
          ]
        );
      }
    }
    console.log('Menu de démonstration créé.');
  }

  console.log('\nServeur : npm run dev (backend) + npm run dev (frontend)');
  console.log('Site : http://localhost:5173');
  console.log('Connexion gérant : http://localhost:5173/login');
  console.log('Scannez ou ouvrez l’URL d’une table ci-dessus pour le menu client.');
}

main()
  .then(async () => {
    await close();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error('Erreur de seed :', err);
    try {
      await close();
    } catch (_) {
      /* ignore */
    }
    process.exit(1);
  });
