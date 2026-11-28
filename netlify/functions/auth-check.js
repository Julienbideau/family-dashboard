import { json, isAuthorized, unauthorized } from '../lib/http.js';

// Vérifie le code secret sans appeler Netatmo.
export default async (req) => (isAuthorized(req) ? json(200, { ok: true }) : unauthorized());
