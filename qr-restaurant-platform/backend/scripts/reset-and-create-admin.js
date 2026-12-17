/**
 * Réinitialise la base (supprime le jeu de données de démonstration) et crée
 * un compte administrateur réel, seul maître de la plateforme.
 *
 * Usage :
 *   node scripts/reset-and-create-admin.js --email <email> --password <mot_de_passe>
 *   (ou via ADMIN_EMAIL / ADMIN_PASSWORD)
 */
const bcrypt = require('bcryptjs');
const { pool, close } = require('../src/config/db');
const { ROUNDS } = require('../src/controllers/authController');

function parseArgs() {
  const args = process.argv.slice(2);
  const result = { email: null, password: null };
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--email' && args[i + 1]) result.email = args[i + 1];
    if (args[i] === '--password' && args[i + 1]) result.password = args[i + 1];
  }
  if (!result.email) result.email = process.env.ADMIN_EMAIL;
  if (!result.password) result.password = process.env.ADMIN_PASSWORD;
  return result;
}

function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function main() {
  const { email, password } = parseArgs();

  if (!email || !validateEmail(email)) {
    console.error('❌ Email administrateur invalide. Utilisez --email vous@exemple.com');
    process.exit(1);
  }
  if (!password || password.length < 8) {
    console.error('❌ Le mot de passe doit contenir au moins 8 caractères.');
    process.exit(1);
  }
  if (password.length > 72) {
    console.error('❌ Le mot de passe est trop long (72 caractères maximum).');
    process.exit(1);
  }

  console.log('Suppression du jeu de données de démonstration…');

  // 1. Vider toutes les tables de données (les migrations et schema_migrations sont conservées).
  await pool.query(
    `TRUNCATE TABLE
       payment_credentials, cash_movements, cash_sessions,
       product_availability_history, order_status_history, audit_logs,
       payments, order_items, orders, products, categories, tables, zones,
       users, restaurants
     RESTART IDENTITY CASCADE`
  );
  // Réinitialiser la numérotation atomique des commandes.
  await pool.query('ALTER SEQUENCE order_number_seq RESTART WITH 1');

  // 2. Créer le compte administrateur (sans restaurant : il supervise la plateforme).
  const hash = await bcrypt.hash(password, ROUNDS);
  const result = await pool.query(
    `INSERT INTO users (email, password_hash, role, restaurant_id, name, active)
     VALUES ($1, $2, 'admin', NULL, 'Administrateur', TRUE)
     RETURNING id, email, role`,
    [email.toLowerCase(), hash]
  );

  console.log('✅ Données de démonstration supprimées (restaurant, comptes, menu, tables…).');
  console.log(`✅ Compte administrateur créé : ${result.rows[0].email}`);
  console.log('');
  console.log('Étapes suivantes :');
  console.log('  1. Connectez-vous avec ce compte sur http://localhost:5173/login');
  console.log('  2. Depuis « Administration plateforme », créez votre restaurant réel');
  console.log('     (avec le gérant, la devise, le téléphone, etc.)');
  console.log('  3. Le gérant se connecte à son tour et configure son menu, ses tables et son QR.');
}

main()
  .then(async () => {
    await close();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error('Erreur :', err);
    try {
      await close();
    } catch (_) {
      /* ignore */
    }
    process.exit(1);
  });
