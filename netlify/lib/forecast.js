import { getStore } from '@netlify/blobs';

// Prévisions Open-Meteo (gratuit, sans clé), mises en cache 30 min.
const CACHE_MS = 30 * 60 * 1000;
const cacheStore = () => getStore('cache');

async function fetchOpenMeteo({ lat, lon }) {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude: lat.toFixed(3),
    longitude: lon.toFixed(3),
    hourly: 'temperature_2m,relative_humidity_2m,precipitation_probability,precipitation,weather_code',
    current: 'temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m',
    forecast_days: '2',
    timezone: 'Europe/Paris'
  }).toString();

  const res = await fetch(url);
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`);
  return res.json();
}

export function parseOpenMeteo(data) {
  const offsetMs = (data.utc_offset_seconds ?? 0) * 1000;
  const h = data.hourly ?? {};
  const hours = (h.time ?? []).map((time, i) => ({
    ts: Date.parse(`${time}:00Z`) - offsetMs,
    hour: Number(time.slice(11, 13)),
    temperature: h.temperature_2m?.[i] ?? null,
    humidity: h.relative_humidity_2m?.[i] ?? null,
    precipProb: h.precipitation_probability?.[i] ?? null,
    precip: h.precipitation?.[i] ?? null,
    weatherCode: h.weather_code?.[i] ?? null
  }));

  const c = data.current ?? {};
  return {
    current: {
      temperature: c.temperature_2m ?? null,
      humidity: c.relative_humidity_2m ?? null,
      precipitation: c.precipitation ?? 0,
      weatherCode: c.weather_code ?? null,
      windSpeed: c.wind_speed_10m ?? null
    },
    hours
  };
}

export async function getForecast(location) {
  if (!location) return null;

  const store = cacheStore();
  const cached = await store.get('forecast', { type: 'json' }).catch(() => null);
  if (
    cached &&
    Date.now() - cached.fetchedAt < CACHE_MS &&
    cached.lat === location.lat &&
    cached.lon === location.lon
  ) {
    return parseOpenMeteo(cached.data);
  }

  const data = await fetchOpenMeteo(location);
  await store.setJSON('forecast', { fetchedAt: Date.now(), ...location, data }).catch(() => {});
  return parseOpenMeteo(data);
}
