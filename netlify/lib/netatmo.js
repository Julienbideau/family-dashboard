import { getStore } from '@netlify/blobs';

// Les tokens Netatmo vivent côté serveur (Netlify Blobs) : on se connecte une
// seule fois, puis le serveur renouvelle l'access token (3 h) tout seul et
// enregistre à chaque fois le NOUVEAU refresh token renvoyé par Netatmo.
export const NETATMO_SCOPES = 'read_station read_camera';

const TOKEN_KEY = 'tokens';
const tokenStore = () => getStore({ name: 'netatmo', consistency: 'strong' });

export class NetatmoAuthRequired extends Error {
  constructor(message = 'Netatmo non connecté') {
    super(message);
    this.code = 'netatmo_auth_required';
  }
}

async function tokenRequest(params) {
  const res = await fetch('https://api.netatmo.com/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.NETATMO_CLIENT_ID,
      client_secret: process.env.NETATMO_CLIENT_SECRET,
      ...params
    })
  });
  const body = await res.json().catch(() => ({}));

  if (!res.ok || !body.access_token) {
    const err = new Error(`Netatmo token ${res.status}: ${body.error ?? 'réponse invalide'}`);
    err.oauthError = body.error;
    throw err;
  }

  return {
    access_token: body.access_token,
    refresh_token: body.refresh_token,
    // Marge de 2 minutes pour ne jamais envoyer un token sur le point d'expirer.
    expires_at: Date.now() + ((body.expires_in ?? 10800) - 120) * 1000,
    scope: body.scope
  };
}

async function loadTokens() {
  return tokenStore().get(TOKEN_KEY, { type: 'json' });
}

async function saveTokens(tokens) {
  await tokenStore().setJSON(TOKEN_KEY, { ...tokens, updated_at: Date.now() });
}

export async function exchangeCode(code, redirectUri) {
  const tokens = await tokenRequest({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    scope: NETATMO_SCOPES
  });
  await saveTokens(tokens);
  return tokens;
}

async function refresh(refreshToken) {
  const tokens = await tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken });
  await saveTokens(tokens);
  return tokens.access_token;
}

export async function getAccessToken() {
  let tokens = await loadTokens();

  // Migration : si rien n'est encore stocké, on tente le refresh token de l'env une fois.
  if (!tokens && process.env.NETATMO_REFRESH_TOKEN) {
    tokens = { refresh_token: process.env.NETATMO_REFRESH_TOKEN, expires_at: 0 };
  }
  if (!tokens?.refresh_token) throw new NetatmoAuthRequired();

  if (tokens.access_token && tokens.expires_at > Date.now()) return tokens.access_token;

  try {
    return await refresh(tokens.refresh_token);
  } catch (error) {
    // Une autre invocation (ex. la fonction de notif) a peut-être renouvelé le
    // token en même temps : on relit le stockage avant d'abandonner.
    const latest = await loadTokens();
    if (latest?.refresh_token && latest.refresh_token !== tokens.refresh_token) {
      if (latest.access_token && latest.expires_at > Date.now()) return latest.access_token;
      return refresh(latest.refresh_token);
    }
    if (error.oauthError === 'invalid_grant') {
      await tokenStore().delete(TOKEN_KEY);
      throw new NetatmoAuthRequired('Netatmo a révoqué la connexion, reconnecte-toi');
    }
    throw error;
  }
}

async function expireAccessToken() {
  const tokens = await loadTokens();
  if (tokens) await saveTokens({ ...tokens, expires_at: 0 });
}

async function netatmoGet(path, params = {}, retry = true) {
  const token = await getAccessToken();
  const url = new URL(path, 'https://api.netatmo.com');
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));

  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const body = await res.json().catch(() => ({}));
  if (res.ok) return body;

  const code = body?.error?.code;
  // 2 = token invalide, 3 = token expiré : on force un renouvellement et on réessaie une fois.
  if (retry && (code === 2 || code === 3)) {
    await expireAccessToken();
    return netatmoGet(path, params, false);
  }

  const err = new Error(`Netatmo ${path} ${res.status}: ${body?.error?.message ?? ''}`);
  err.status = res.status;
  err.netatmoCode = code;
  throw err;
}

const measure = (module) => (module.reachable === false ? null : module.dashboard_data ?? null);

function toRoom(module, fallbackName) {
  const d = measure(module);
  return {
    id: module._id,
    name: module.module_name || fallbackName,
    temperature: d?.Temperature ?? null,
    humidity: d?.Humidity ?? null,
    co2: d?.CO2 ?? null,
    pressure: d?.Pressure ?? null,
    noise: d?.Noise ?? null,
    temperatureTrend: d?.temp_trend ?? null,
    measuredAt: d?.time_utc ? d.time_utc * 1000 : null
  };
}

export async function getStationData() {
  const res = await netatmoGet('/api/getstationsdata');
  const device = res.body?.devices?.[0];
  if (!device) throw new Error('Aucune station météo Netatmo trouvée');

  const rooms = [toRoom(device, 'Station principale')];
  let outdoor = null;
  let rain = null;
  let wind = null;

  for (const module of device.modules ?? []) {
    const d = measure(module);
    switch (module.type) {
      case 'NAModule1': // extérieur
        if (d?.Temperature != null && d?.Humidity != null) {
          outdoor = {
            name: module.module_name || 'Extérieur',
            temperature: d.Temperature,
            humidity: d.Humidity,
            temperatureTrend: d.temp_trend ?? null,
            measuredAt: d.time_utc ? d.time_utc * 1000 : null
          };
        }
        break;
      case 'NAModule4': // module intérieur additionnel
        rooms.push(toRoom(module, 'Module intérieur'));
        break;
      case 'NAModule3': // pluviomètre
        if (d) rain = { lastMm: d.Rain ?? 0, lastHourMm: d.sum_rain_1 ?? 0 };
        break;
      case 'NAModule2': // anémomètre
        if (d) wind = { speed: d.WindStrength ?? null, gust: d.GustStrength ?? null };
        break;
    }
  }

  const envLat = Number(process.env.HOME_LAT);
  const envLon = Number(process.env.HOME_LON);
  const [lon, lat] = device.place?.location ?? [];
  const location = envLat && envLon ? { lat: envLat, lon: envLon } : lat && lon ? { lat, lon } : null;

  return {
    stationName: device.station_name || device.home_name || 'Maison',
    location,
    rooms,
    outdoor: outdoor && { ...outdoor, rain, wind }
  };
}

// Présence via Netatmo Security : seules les caméras intérieures avec
// reconnaissance faciale exposent les personnes (out_of_sight = absent).
export async function getPresence() {
  try {
    const res = await netatmoGet('/api/gethomedata', { size: 0 });
    const persons = (res.body?.homes ?? [])
      .flatMap((home) => home.persons ?? [])
      .filter((p) => p.pseudo);

    if (persons.length === 0) return { available: false, reason: 'no_known_person' };

    return {
      available: true,
      someoneHome: persons.some((p) => !p.out_of_sight),
      people: persons.map((p) => ({ name: p.pseudo, home: !p.out_of_sight, lastSeen: p.last_seen ? p.last_seen * 1000 : null }))
    };
  } catch (error) {
    if (error instanceof NetatmoAuthRequired) throw error;
    // 13 = scope manquant (connexion faite avant l'ajout de read_camera).
    return { available: false, reason: error.netatmoCode === 13 ? 'scope' : 'error' };
  }
}
