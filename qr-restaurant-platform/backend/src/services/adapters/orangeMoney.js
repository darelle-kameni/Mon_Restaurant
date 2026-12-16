const crypto = require('crypto');
const { PaymentAdapter, PaymentAdapterError } = require('../paymentAdapter');
const { extractSignature, verifyHmacSignature } = require('../../utils/webhookSignature');

/**
 * Adaptateur Orange Money — API « Webpayment » (Orange Money Africa).
 *
 * L'API Orange Money varie selon le pays et l'environnement (sandbox/production).
 * Tous les points d'entrée sont donc configurables via les identifiants du
 * restaurant (`base_url`, `country`). Exemples :
 *   - Orange Money Africa : https://api.orange.com
 *   - Les sandbox sont fournies par Orange lors de l'ouverture du compte marchand.
 *
 * Flux :
 *   - OAuth2 token : POST {base_url}/oauth/v2/token (client_credentials)
 *   - Webpayment   : POST {base_url}/orange-money-webpay/{country}/v1/webpayment
 *   - Notification : notif_url (webhook) → confirmée par polling du statut
 */
class OrangeMoneyAdapter extends PaymentAdapter {
  get providerName() {
    return 'Orange Money';
  }

  get providerId() {
    return 'orange_money';
  }

  async getToken(credentials) {
    const { username, password, base_url } = credentials.config;
    const response = await fetch(`${base_url}/oauth/v2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'client_credentials' }),
    });
    // Orange peut accepter soit Basic Auth, soit body. On tente Basic Auth par défaut.
    // (réécriture ci-dessous si la première tentative échoue)
    if (!response.ok) {
      const retry = await fetch(`${base_url}/oauth/v2/token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`,
        },
        body: new URLSearchParams({ grant_type: 'client_credentials' }),
      });
      if (!retry.ok) {
        throw new PaymentAdapterError(
          `Échec d'authentification Orange Money (${retry.status})`,
          'auth_failed'
        );
      }
      const data = await retry.json();
      if (!data.access_token) {
        throw new PaymentAdapterError('Token Orange Money manquant', 'auth_failed');
      }
      return data.access_token;
    }
    const data = await response.json();
    if (!data.access_token) {
      throw new PaymentAdapterError('Token Orange Money manquant', 'auth_failed');
    }
    return data.access_token;
  }

  async initiate({ credentials, paymentId, orderId, amount, phone, operator, metadata = {} }) {
    if (!credentials || !credentials.enabled) {
      throw new PaymentAdapterError(
        'Identifiants Orange Money non configurés pour ce restaurant',
        'not_configured'
      );
    }
    const { merchant_code, base_url, country = 'CI' } = credentials.config;

    const token = await this.getToken(credentials);
    const referenceId = crypto.randomBytes(8).toString('hex');

    const body = {
      merchant_key: merchant_code,
      currency: metadata.currency || 'XOF',
      order_id: String(paymentId),
      amount: Number(amount).toFixed(2),
      return_url: metadata.returnUrl || '',
      cancel_url: metadata.cancelUrl || '',
      notif_url: metadata.notifUrl || '',
      lang: metadata.lang || 'fr',
      reference: referenceId,
    };

    const response = await fetch(
      `${base_url}/orange-money-webpay/${country.toLowerCase()}/v1/webpayment`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      }
    );

    if (!response.ok) {
      let reason = `webpayment échoué (${response.status})`;
      try {
        const data = await response.json();
        reason = data.message || data.error_description || reason;
      } catch {
        /* corps non JSON */
      }
      throw new PaymentAdapterError(reason, 'request_failed');
    }

    const data = await response.json();
    // Orange renvoie généralement une URL de paiement (pay_token) vers laquelle
    // rediriger l'utilisateur, ou un statut immédiat.
    return {
      providerReference: data.pay_token || data.reference || referenceId,
      pending: true,
      paymentUrl: data.payment_url || data.pay_redirect_url || null,
    };
  }

  async getStatus(credentials, referenceId) {
    if (!credentials) return null;
    const { base_url, country = 'CI' } = credentials.config;
    const token = await this.getToken(credentials);
    // Endpoint de statut Orange Money (varie selon le pays) — à ajuster si besoin.
    const response = await fetch(
      `${base_url}/orange-money-webpay/${country.toLowerCase()}/v1/transactionstatus`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ order_id: referenceId }),
      }
    );
    if (!response.ok) return null;
    const data = await response.json();
    // Statuts courants Orange : SUCCESS, FAILED, PENDING, INITIATED
    return {
      status: data.status,
      financialTransactionId: data.transaction_id || data.transactionId,
      reason: data.message,
    };
  }

  async verifyWebhook({ credentials, body, headers = {}, rawBody }) {
    // Vérification de signature HMAC si un secret est configuré par le gérant.
    const secret = credentials?.config?.webhook_secret;
    if (secret) {
      const signature = extractSignature(headers);
      if (!verifyHmacSignature({ secret, rawBody, signature })) {
        throw new PaymentAdapterError('Signature webhook invalide', 'invalid_signature');
      }
    }

    const referenceId = body?.reference || body?.order_id;
    if (!referenceId) {
      throw new PaymentAdapterError('référence manquante dans le webhook', 'invalid_payload');
    }
    return { referenceId };
  }

  async refund({ credentials, paymentId, amount, reason }) {
    throw new PaymentAdapterError('Remboursement Orange Money non implémenté', 'not_implemented');
  }
}

module.exports = OrangeMoneyAdapter;
