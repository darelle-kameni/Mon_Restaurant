const { registerAdapter } = require('../paymentAdapter');
const MtnMoMoAdapter = require('./mtnMoMo');
const OrangeMoneyAdapter = require('./orangeMoney');

/**
 * Enregistre les adaptateurs de paiement réels dans le registre global.
 * Appelé une seule fois au démarrage du serveur.
 */
function registerBuiltinAdapters() {
  registerAdapter('mtn_momo', new MtnMoMoAdapter());
  registerAdapter('orange_money', new OrangeMoneyAdapter());
}

module.exports = { registerBuiltinAdapters };
