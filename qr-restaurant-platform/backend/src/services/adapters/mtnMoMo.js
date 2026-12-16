const crypto = require('crypto');
const { PaymentAdapter, PaymentAdapterError } = require('../paymentAdapter');
const { extractSignature, verifyHmacSignature } = require('../../utils/webhookSignature');

/**
 * Adaptateur MTN Mobile Money — API « Collection » (request to pay).
 *
 * Endpoints (API Collection standard MTN MoMo) :
 *   - OAuth2 token  : POST {base_url}/collection/token/
 *   - requestToPay  : POST {base_url}/collection/v1_0/requesttopay
 *   - statut        : GET  {base_url}/collection/v1_0/requesttopay/{referenceId}
 *
 * La valeur `base_url` est configurable par restaurant :
 *   - Sandbox  : https://sandbox.momodeveloper.mtn.com
 *   - Prod     : https://momodeveloper.mtn.com  (ou URL régionale fournie par MTN)
 *
 * Le montant doit être exprimé dans l'unité de la devise (ex : XOF sans décimales).
 */
class MtnMoMoAdapter extends PaymentAdapter {
  get providerName() {
    return 'MTN Mobile Money';
  }

  get providerId() {
    return 'mtn_momo';
  }

  async getToken(credentials) {
    const { api_user, api_key, base_url } = credentials.config;
    const response = await fetch(`${base_url}/collection/token/`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${api_user}:${api_key}`).toString('base64')}`,
        'Ocp-Apim-Subscription-Key': api_key,
      },
    });
    if (!response.ok) {
      throw new PaymentAdapterError(
        `Échec d'authentification MTN MoMo (${response.status})`,
        'auth_failed'
      );
    }
    const data = await response.json();
    if (!data.access_token) {
      throw new PaymentAdapterError('Token MTN MoMo manquant dans la réponse', 'auth_failed');
    }
    return data.access_token;
  }

  async initiate({ credentials, paymentId, orderId, amount, phone, operator, metadata = {} }) {
    if (!credentials || !credentials.enabled) {
      throw new PaymentAdapterError('Identifiants MTN MoMo non configurés pour ce restaurant', 'not_configured');
    }
    const { api_key, base_url, target_environment = 'sandbox' } = credentials.config;

    const token = await this.getToken(credentials);
    const referenceId = crypto.randomUUID();

    // MTN attend le montant sans décimales pour les devises à 0 décimale (XOF/XAF).
    const amountString = String(Math.round(Number(amount)));
    const partyId = String(phone || '').replace(/^\+/, '');

    const body = {
      amount: amountString,
      currency: metadata.currency || 'XOF',
      externalId: String(paymentId),
      payer: { partyIdType: 'MSISDN', partyId },
      payerMessage: metadata.message || 'Paiement commande',
      payeeNote: metadata.note || '',
    };

    const headers = {
      Authorization: `Bearer ${token}`,
      'X-Reference-Id': referenceId,
      'X-Target-Environment': target_environment,
      'Ocp-Apim-Subscription-Key': api_key,
      'Content-Type': 'application/json',
    };
    if (metadata.callbackUrl) headers['X-Callback-Url'] = metadata.callbackUrl;

    const response = await fetch(`${base_url}/collection/v1_0/requesttopay`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });

    // 202 = accepté. Sinon, on lit le motif et on lève une erreur.
    if (response.status !== 202) {
      let reason = `requesttopay échoué (${response.status})`;
      try {
        const data = await response.json();
        reason = data.message || data.error || reason;
      } catch {
        /* corps non JSON */
      }
      throw new PaymentAdapterError(reason, 'request_failed');
    }

    return {
      providerReference: referenceId,
      pending: true,
      expiresAt: new Date(Date.now() + 15 * 60000).toISOString(),
    };
  }

  async getStatus(credentials, referenceId) {
    if (!credentials) return null;
    const { api_key, base_url, target_environment = 'sandbox' } = credentials.config;
    const token = await this.getToken(credentials);
    const response = await fetch(`${base_url}/collection/v1_0/requesttopay/${referenceId}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Target-Environment': target_environment,
        'Ocp-Apim-Subscription-Key': api_key,
      },
    });
    if (!response.ok) return null;
    const data = await response.json();
    // Statuts MTN : PENDING, SUCCESSFUL, FAILED
    return {
      status: data.status,
      financialTransactionId: data.financialTransactionId,
      reason: data.reason,
    };
  }

  async verifyWebhook({ credentials, body, headers = {}, rawBody }) {
    // Vérification de signature HMAC si un secret est configuré par le gérant.
    // La source de vérité reste l'appel de statut (polling) via getStatus().
    const secret = credentials?.config?.webhook_secret;
    if (secret) {
      const signature = extractSignature(headers);
      if (!verifyHmacSignature({ secret, rawBody, signature })) {
        throw new PaymentAdapterError('Signature webhook invalide', 'invalid_signature');
      }
    }

    const referenceId = body?.referenceId || body?.externalId;
    if (!referenceId) {
      throw new PaymentAdapterError('referenceId manquant dans le webhook', 'invalid_payload');
    }
    return { referenceId };
  }

  async refund({ credentials, paymentId, amount, reason }) {
    // L'API de remboursement MTN MoMo (Disbursements) est distincte de l'API
    // Collection. À brancher selon le contrat commercial MTN.
    throw new PaymentAdapterError('Remboursement MTN MoMo non implémenté', 'not_implemented');
  }
}

module.exports = MtnMoMoAdapter;
