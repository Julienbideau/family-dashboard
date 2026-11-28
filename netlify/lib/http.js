import { timingSafeEqual } from 'node:crypto';

export function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store'
    }
  });
}

// Comparaison à temps constant du code secret partagé de la famille.
export function isAuthorized(req) {
  const expected = process.env.APP_SECRET_CODE;
  const provided = req.headers.get('x-app-secret');
  if (!expected || !provided) return false;

  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const unauthorized = () => json(401, { error: 'unauthorized' });
