import { json, isAuthorized, unauthorized } from '../lib/http.js';
import { exchangeCode } from '../lib/netatmo.js';

// Reçoit le code OAuth du front, l'échange et stocke les tokens côté serveur.
// Les tokens ne repartent jamais vers le navigateur.
export default async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (!isAuthorized(req)) return unauthorized();
  if (!process.env.NETATMO_CLIENT_ID || !process.env.NETATMO_CLIENT_SECRET) {
    return json(500, { error: 'missing_netatmo_config' });
  }

  const { code, redirectUri } = await req.json().catch(() => ({}));
  if (!code || !redirectUri) return json(400, { error: 'missing_code' });

  try {
    const tokens = await exchangeCode(code, redirectUri);
    return json(200, { success: true, scope: tokens.scope });
  } catch (error) {
    console.error('netatmo-callback:', error.message);
    return json(502, { error: 'exchange_failed', message: error.message });
  }
};
