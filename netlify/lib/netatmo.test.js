import { describe, it, expect, vi, beforeEach } from 'vitest';

// Faux Netlify Blobs en mémoire
const blobs = new Map();
vi.mock('@netlify/blobs', () => ({
  getStore: () => ({
    get: async (key) => blobs.get(key) ?? null,
    setJSON: async (key, value) => void blobs.set(key, structuredClone(value)),
    delete: async (key) => void blobs.delete(key)
  })
}));

const { getAccessToken, exchangeCode, getStationData, NetatmoAuthRequired } = await import('./netatmo.js');

// Faux serveur Netatmo qui fait tourner les refresh tokens comme le vrai :
// chaque refresh invalide l'ancien refresh token.
let validRefresh;
let counter;
let tokenCalls;
function fakeNetatmo(stationBody) {
  return vi.fn(async (url, init = {}) => {
    const u = String(url);
    if (u.endsWith('/oauth2/token')) {
      tokenCalls++;
      const p = new URLSearchParams(init.body);
      if (p.get('grant_type') === 'refresh_token' && p.get('refresh_token') !== validRefresh) {
        return Response.json({ error: 'invalid_grant' }, { status: 400 });
      }
      counter++;
      validRefresh = `refresh-${counter}`;
      return Response.json({ access_token: `access-${counter}`, refresh_token: validRefresh, expires_in: 10800, scope: ['read_station'] });
    }
    if (u.includes('/api/getstationsdata')) return Response.json({ body: stationBody });
    throw new Error(`URL inattendue ${u}`);
  });
}

beforeEach(() => {
  blobs.clear();
  validRefresh = null;
  counter = 0;
  tokenCalls = 0;
  process.env.NETATMO_CLIENT_ID = 'id';
  process.env.NETATMO_CLIENT_SECRET = 'secret';
  delete process.env.NETATMO_REFRESH_TOKEN;
  vi.useRealTimers();
});

describe('tokens Netatmo côté serveur', () => {
  it('demande une connexion tant que rien n’est stocké', async () => {
    globalThis.fetch = fakeNetatmo();
    await expect(getAccessToken()).rejects.toBeInstanceOf(NetatmoAuthRequired);
  });

  it('reste connecté plusieurs jours en enregistrant chaque nouveau refresh token', async () => {
    globalThis.fetch = fakeNetatmo();
    vi.useFakeTimers();
    await exchangeCode('code', 'https://x/netatmo-callback');

    // 5 jours, un appel toutes les heures : l'access token expire toutes les 3 h
    for (let hour = 0; hour < 5 * 24; hour++) {
      const token = await getAccessToken();
      expect(token).toMatch(/^access-/);
      vi.advanceTimersByTime(3600 * 1000);
    }
    expect(blobs.get('tokens').refresh_token).toBe(validRefresh);
    expect(tokenCalls).toBeGreaterThan(30); // il a bien renouvelé, sans jamais perdre la connexion
  });

  it('réutilise l’access token tant qu’il est valide', async () => {
    globalThis.fetch = fakeNetatmo();
    await exchangeCode('code', 'https://x/netatmo-callback');
    await getAccessToken();
    await getAccessToken();
    expect(tokenCalls).toBe(1);
  });

  it('récupère le token renouvelé par une autre invocation en parallèle', async () => {
    globalThis.fetch = fakeNetatmo();
    vi.useFakeTimers();
    await exchangeCode('code', 'https://x/netatmo-callback');
    vi.advanceTimersByTime(4 * 3600 * 1000);

    const stale = structuredClone(blobs.get('tokens'));
    await getAccessToken(); // ex. la fonction de notif renouvelle → refresh-1 invalidé
    // une autre invocation avait lu l'ancien état juste avant
    const realGet = blobs.get.bind(blobs);
    let first = true;
    blobs.get = (k) => (k === 'tokens' && first ? ((first = false), stale) : realGet(k));
    await expect(getAccessToken()).resolves.toMatch(/^access-/);
    blobs.get = realGet;
  });

  it('demande de se reconnecter si Netatmo révoque la connexion', async () => {
    globalThis.fetch = fakeNetatmo();
    vi.useFakeTimers();
    await exchangeCode('code', 'https://x/netatmo-callback');
    validRefresh = 'révoqué';
    vi.advanceTimersByTime(4 * 3600 * 1000);
    await expect(getAccessToken()).rejects.toBeInstanceOf(NetatmoAuthRequired);
    expect(blobs.has('tokens')).toBe(false);
  });
});

describe('getStationData', () => {
  it('lit les pièces, l’extérieur, la pluie, et ne transforme pas un capteur muet en 0', async () => {
    globalThis.fetch = fakeNetatmo({
      devices: [{
        _id: 'main', module_name: 'Salon', reachable: true, place: { location: [-1.55, 47.21] },
        dashboard_data: { Temperature: 20.5, Humidity: 68, CO2: 900, Pressure: 1015, Noise: 40, time_utc: 1 },
        modules: [
          { _id: 'ext', type: 'NAModule1', module_name: 'Jardin', reachable: false, dashboard_data: { Temperature: 0, Humidity: 0 } },
          { _id: 'ch', type: 'NAModule4', module_name: 'Chambre', reachable: true, dashboard_data: { Temperature: 18, Humidity: 74, CO2: 1500 } },
          { _id: 'rain', type: 'NAModule3', reachable: true, dashboard_data: { Rain: 0.3, sum_rain_1: 1.2 } },
          { _id: 'wind', type: 'NAModule2', reachable: true, dashboard_data: { WindStrength: 12, GustStrength: 30 } }
        ]
      }]
    });
    await exchangeCode('code', 'https://x/netatmo-callback');
    const station = await getStationData();

    expect(station.rooms.map((r) => r.name)).toEqual(['Salon', 'Chambre']); // l'anémomètre n'est plus pris pour une pièce
    expect(station.outdoor).toBeNull(); // module injoignable → pas de faux 0 °C / 0 %
    expect(station.location).toEqual({ lat: 47.21, lon: -1.55 });
  });
});
