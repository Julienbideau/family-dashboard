import { json, isAuthorized, unauthorized } from '../lib/http.js';
import { buildClimateReport } from '../lib/climate.js';
import { decideNotifications } from '../lib/notify-rules.js';
import { sendNtfy, isNtfyConfigured } from '../lib/ntfy.js';

// POST : envoie une notif de test et montre ce que les règles enverraient maintenant
// (sans toucher aux délais anti-spam).
export default async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (!isAuthorized(req)) return unauthorized();
  if (!isNtfyConfigured()) return json(400, { error: 'ntfy_not_configured' });

  await sendNtfy({ title: 'Test Family Dashboard', message: 'Les notifications fonctionnent 👍', tags: ['white_check_mark'] });

  let wouldSend = null;
  try {
    wouldSend = decideNotifications(await buildClimateReport(), {}).toSend;
  } catch (error) {
    wouldSend = { error: error.message };
  }
  return json(200, { sent: true, wouldSend });
};
