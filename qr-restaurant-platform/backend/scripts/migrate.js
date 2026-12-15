const { runMigrations, close } = require('../src/config/db');

runMigrations()
  .then(async () => {
    console.log('Migrations à jour.');
    await close();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error('Erreur de migration :', err);
    try {
      await close();
    } catch (_) {
      /* ignore */
    }
    process.exit(1);
  });
