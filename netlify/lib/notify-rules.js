// Règles de notification (pures) : quand et quoi envoyer, sans spammer.

export const NOTIFY_RULES = {
  quietStart: 22, // pas de notif entre 22h…
  quietEnd: 7, // …et 7h
  co2CooldownMin: 60,
  humidityCooldownMin: 240,
  netatmoCooldownMin: 24 * 60,
  timeZone: 'Europe/Paris'
};

export function localHour(nowMs, timeZone = NOTIFY_RULES.timeZone) {
  // formatToParts : en fr-FR, format() renvoie « 15 h », pas un nombre.
  const parts = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone }).formatToParts(new Date(nowMs));
  return Number(parts.find((p) => p.type === 'hour').value);
}

const canSend = (state, key, cooldownMin, nowMs) => !state[key] || nowMs - state[key] >= cooldownMin * 60 * 1000;

const fmt = (v) => v.toLocaleString('fr-FR');

/**
 * @returns {{ toSend: Array<{title, message, priority, tags}>, state: object }}
 * state = { [clé]: timestamp du dernier envoi }
 */
export function decideNotifications(report, state = {}, nowMs = Date.now(), rules = NOTIFY_RULES) {
  const hour = localHour(nowMs, rules.timeZone);
  if (hour >= rules.quietStart || hour < rules.quietEnd) return { toSend: [], state, skipped: 'quiet_hours' };

  // Personne à la maison : inutile de demander d'ouvrir. Présence inconnue = on notifie.
  if (report.presence?.available && report.presence.someoneHome === false) {
    return { toSend: [], state, skipped: 'nobody_home' };
  }

  const toSend = [];
  const next = { ...state };

  for (const room of report.rooms) {
    const a = room.advice;
    const key = `co2:${room.name}`;
    if (a.action === 'OUVRIR' && a.why === 'co2' && a.level === 'high' && canSend(state, key, rules.co2CooldownMin, nowMs)) {
      toSend.push({
        title: `Aère : ${room.name}`,
        message: `CO₂ à ${room.co2} ppm. ${a.durationMin} min d'ouverture suffisent.`,
        priority: 4,
        tags: ['warning']
      });
      next[key] = nowMs;
    }
  }

  const humid = report.rooms.filter(
    (r) => r.advice.action === 'OUVRIR' && r.advice.why === 'humidity' && r.advice.level === 'high'
  );
  if (humid.length > 0 && canSend(state, 'humidity', rules.humidityCooldownMin, nowMs)) {
    const maxGain = Math.max(...humid.map((r) => r.advice.gain));
    const detail = humid.map((r) => `${r.name} ${r.humidity} %`).join(', ');
    toSend.push({
      title: 'Bon moment pour aérer',
      message: `${detail}. L'air dehors est plus sec (jusqu'à ${fmt(maxGain)} g/m³ de moins). Ouvre ${humid[0].advice.durationMin} min.`,
      priority: 3,
      tags: ['droplet']
    });
    next.humidity = nowMs;
  }

  return { toSend, state: next };
}

export function netatmoDisconnectedNotification(state = {}, nowMs = Date.now(), rules = NOTIFY_RULES) {
  if (!canSend(state, 'netatmo', rules.netatmoCooldownMin, nowMs)) return { toSend: [], state };
  return {
    toSend: [{
      title: 'Netatmo déconnecté',
      message: 'Le dashboard ne reçoit plus les mesures. Ouvre-le et clique sur « Connecter Netatmo ».',
      priority: 3,
      tags: ['electric_plug']
    }],
    state: { ...state, netatmo: nowMs }
  };
}
