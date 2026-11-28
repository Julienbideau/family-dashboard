// Moteur de conseil d'aération. Fonctions pures, partagées par le dashboard
// (get-climate) et les notifications (notify). Le critère clé est l'humidité
// ABSOLUE (g/m³) : l'air extérieur ne sèche la maison que s'il contient moins
// d'eau que l'air intérieur, quelle que soit son humidité relative.

export const THRESHOLDS = {
  co2High: 1400, // ppm : aérer quoi qu'il arrive
  co2Elevated: 1000, // ppm : aérer conseillé
  rhMold: 70, // % : risque de moisissures si ça dure
  rhHigh: 65, // % : trop humide
  rhTarget: 60, // % : au-dessus, chaque occasion d'assécher est bonne
  rhLow: 35, // % : trop sec
  gainGood: 2, // g/m³ : aération vraiment efficace
  gainMin: 1, // g/m³ : gain modeste
  rainProb: 40 // % : au-dessus, un créneau n'est pas proposé
};

const LEVEL_RANK = { none: 0, low: 1, medium: 2, high: 3 };

const round1 = (v) => (v == null ? null : Math.round(v * 10) / 10);

export function saturationVaporPressure(temperature) {
  return 6.112 * Math.exp((17.67 * temperature) / (temperature + 243.5));
}

/** Humidité absolue en g/m³ (null si une mesure manque). */
export function absoluteHumidity(temperature, relativeHumidity) {
  if (temperature == null || relativeHumidity == null) return null;
  const vaporPressureHpa = (relativeHumidity / 100) * saturationVaporPressure(temperature);
  return ((vaporPressureHpa * 100) / (461.5 * (temperature + 273.15))) * 1000;
}

export function dewPoint(temperature, relativeHumidity) {
  if (temperature == null || !relativeHumidity) return null;
  const gamma = Math.log(relativeHumidity / 100) + (17.67 * temperature) / (243.5 + temperature);
  return (243.5 * gamma) / (17.67 - gamma);
}

/**
 * Durée d'aération conseillée (ouverture en grand), selon la température dehors.
 * Par grand froid l'air se renouvelle vite et les murs refroidissent : 5 min suffisent.
 * À partir de 15 °C on peut laisser ouvert 30 min sans perdre de chaleur utile.
 * Entre les deux : progression linéaire, arrondie à 5 min (10 °C → 20 min).
 */
export const AIRING = { minMinutes: 5, maxMinutes: 30, coldTemp: 5, mildTemp: 15 };

export function airingMinutes(outdoorTemperature) {
  if (outdoorTemperature == null) return 10;
  const { minMinutes, maxMinutes, coldTemp, mildTemp } = AIRING;
  if (outdoorTemperature <= coldTemp) return minMinutes;
  if (outdoorTemperature >= mildTemp) return maxMinutes;
  const ratio = (outdoorTemperature - coldTemp) / (mildTemp - coldTemp);
  return Math.round((minMinutes + ratio * (maxMinutes - minMinutes)) / 5) * 5;
}

/**
 * Conseil pour une pièce.
 * action : OUVRIR | FERMER | ATTENDRE | INCONNU
 * why    : co2 | humidity | opportunity | dry | rain | ok | sensor | no_outdoor
 */
export function adviseRoom(room, outdoor, { rainNow = false } = {}) {
  const T = THRESHOLDS;
  const indoorAH = absoluteHumidity(room.temperature, room.humidity);
  const outdoorAH = outdoor ? absoluteHumidity(outdoor.temperature, outdoor.humidity) : null;
  const gain = indoorAH != null && outdoorAH != null ? indoorAH - outdoorAH : null;
  const rh = room.humidity;
  const co2 = room.co2;
  const gainTxt = gain != null ? `${round1(gain).toLocaleString('fr-FR')} g/m³` : '';

  const warnings = [];
  if (rh != null && rh >= T.rhMold) warnings.push(`Au-dessus de ${T.rhMold} % : risque de moisissures si ça dure`);

  const base = {
    indoorAH: round1(indoorAH),
    outdoorAH: round1(outdoorAH),
    gain: round1(gain),
    dewPoint: round1(dewPoint(room.temperature, rh)),
    durationMin: airingMinutes(outdoor?.temperature),
    warnings
  };
  const result = (action, level, why, reason) => ({ ...base, action, level, why, reason });

  if (indoorAH == null) return result('INCONNU', 'none', 'sensor', 'Capteur indisponible');

  if (co2 != null && co2 >= T.co2High) {
    return result('OUVRIR', 'high', 'co2', `CO₂ très élevé (${co2} ppm)`);
  }

  if (rainNow) return result('ATTENDRE', 'low', 'rain', 'Il pleut : attends une accalmie');

  if (gain == null) {
    if (co2 != null && co2 >= T.co2Elevated) return result('OUVRIR', 'medium', 'co2', `CO₂ élevé (${co2} ppm)`);
    return result('ATTENDRE', 'none', 'no_outdoor', 'Pas de mesure extérieure');
  }

  if (rh >= T.rhHigh) {
    if (gain >= T.gainGood) {
      return result('OUVRIR', 'high', 'humidity', `Humidité ${rh} % et l'air dehors est plus sec de ${gainTxt}`);
    }
    if (gain >= T.gainMin) {
      return result('OUVRIR', 'medium', 'humidity', `Humidité ${rh} %, gain modeste (${gainTxt} plus sec dehors)`);
    }
    return result('FERMER', 'low', 'humidity', `Humidité ${rh} %, mais l'air dehors est aussi chargé : ouvrir n'assècherait pas`);
  }

  if (co2 != null && co2 >= T.co2Elevated) {
    const cost = gain < 0 ? ` (l'humidité remontera un peu)` : '';
    return result('OUVRIR', 'medium', 'co2', `CO₂ élevé (${co2} ppm)${cost}`);
  }

  if (rh < T.rhLow) return result('FERMER', 'low', 'dry', `Air sec (${rh} %) : inutile d'aérer davantage`);

  if (rh >= T.rhTarget && gain >= T.gainMin) {
    return result('OUVRIR', 'low', 'humidity', `Bon moment pour assécher (${gainTxt} plus sec dehors)`);
  }

  if (gain >= T.gainGood) {
    return result('OUVRIR', 'low', 'opportunity', `Bon moment pour renouveler l'air (${gainTxt} plus sec dehors)`);
  }

  if (gain <= 0) return result('FERMER', 'low', 'humidity', `L'air dehors est plus humide que dedans`);

  return result('FERMER', 'none', 'ok', 'Conditions correctes');
}

/** Verdict global : la pièce qui réclame le plus d'aérer l'emporte. */
export function houseVerdict(rooms) {
  const advised = rooms.filter((r) => r.advice && r.advice.action !== 'INCONNU');
  if (advised.length === 0) return { action: 'INCONNU', level: 'none', reason: 'Aucune mesure disponible', room: null };

  const toOpen = advised
    .filter((r) => r.advice.action === 'OUVRIR')
    .sort((a, b) => LEVEL_RANK[b.advice.level] - LEVEL_RANK[a.advice.level] || (b.advice.gain ?? 0) - (a.advice.gain ?? 0));
  const pick = toOpen[0] ?? advised.find((r) => r.advice.action === 'ATTENDRE') ??
    // sinon : la pièce la plus humide explique pourquoi on garde fermé
    [...advised].sort((a, b) => (b.humidity ?? 0) - (a.humidity ?? 0))[0];

  return {
    action: pick.advice.action,
    level: pick.advice.level,
    why: pick.advice.why,
    reason: pick.advice.reason,
    durationMin: pick.advice.durationMin,
    room: pick.name,
    roomsToOpen: toOpen.map((r) => r.name)
  };
}

/**
 * Prévisions heure par heure avec le gain d'humidité attendu.
 * Les prévisions sont recalées sur la mesure réelle du module extérieur
 * (biais constant), plus fiable que le modèle pour l'heure en cours.
 */
export function buildTimeline(hours, indoorAH, outdoorNow, nowMs = Date.now(), horizonHours = 24) {
  if (!hours?.length) return [];

  const withAH = hours.map((h) => ({ ...h, rawAH: absoluteHumidity(h.temperature, h.humidity) }));
  const current = withAH.reduce((best, h) => (Math.abs(h.ts - nowMs) < Math.abs(best.ts - nowMs) ? h : best));
  const measuredAH = outdoorNow ? absoluteHumidity(outdoorNow.temperature, outdoorNow.humidity) : null;
  const bias = measuredAH != null && current.rawAH != null ? measuredAH - current.rawAH : 0;

  return withAH
    .filter((h) => h.ts > nowMs - 30 * 60 * 1000 && h.ts <= nowMs + horizonHours * 3600 * 1000)
    .map(({ rawAH, ...h }) => {
      const outdoorAH = rawAH != null ? rawAH + bias : null;
      return {
        ...h,
        outdoorAH: round1(outdoorAH),
        gain: indoorAH != null && outdoorAH != null ? round1(indoorAH - outdoorAH) : null
      };
    });
}

/** Meilleur créneau de la journée (7h-22h, sans pluie) pour assécher. */
export function bestWindow(timeline, { fromHour = 7, toHour = 22, nowMs = Date.now() } = {}) {
  const candidates = timeline.filter(
    (h) =>
      h.ts >= nowMs - 30 * 60 * 1000 &&
      h.hour >= fromHour &&
      h.hour < toHour &&
      h.gain != null &&
      (h.precipProb ?? 0) < THRESHOLDS.rainProb &&
      (h.precip ?? 0) < 0.2
  );
  if (candidates.length === 0) return null;
  const best = candidates.reduce((a, b) => (b.gain > a.gain ? b : a));
  return best.gain >= THRESHOLDS.gainMin ? { ...best, durationMin: airingMinutes(best.temperature) } : null;
}
