import { getStore } from '@netlify/blobs';
import { buildClimateReport } from '../lib/climate.js';
import { NetatmoAuthRequired } from '../lib/netatmo.js';
import { decideNotifications, netatmoDisconnectedNotification } from '../lib/notify-rules.js';
import { sendNtfy, isNtfyConfigured } from '../lib/ntfy.js';

// Tourne toutes les 15 min côté Netlify, même quand aucun écran n'est ouvert.
export default async () => {
  if (!isNtfyConfigured()) return new Response('NTFY_TOPIC non configuré');

  const store = getStore({ name: 'notify', consistency: 'strong' });
  const state = (await store.get('state', { type: 'json' })) ?? {};
  const now = Date.now();

  let decision;
  try {
    decision = decideNotifications(await buildClimateReport(now), state, now);
  } catch (error) {
    if (!(error instanceof NetatmoAuthRequired)) throw error;
    decision = netatmoDisconnectedNotification(state, now);
  }

  for (const notification of decision.toSend) await sendNtfy(notification);
  await store.setJSON('state', decision.state);

  return new Response(JSON.stringify({ sent: decision.toSend.length, skipped: decision.skipped ?? null }));
};

export const config = { schedule: '*/15 * * * *' };
