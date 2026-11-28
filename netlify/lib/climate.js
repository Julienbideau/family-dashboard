import { getStationData, getPresence } from './netatmo.js';
import { getForecast } from './forecast.js';
import { adviseRoom, houseVerdict, buildTimeline, bestWindow } from './ventilation.js';

/** Rapport complet utilisé par le dashboard et par les notifications. */
export async function buildClimateReport(nowMs = Date.now()) {
  const station = await getStationData();
  const [presence, forecast] = await Promise.all([
    getPresence(),
    getForecast(station.location).catch((error) => {
      console.error('Prévisions indisponibles:', error.message);
      return null;
    })
  ]);

  const rainNow =
    (forecast?.current?.precipitation ?? 0) > 0.1 || (station.outdoor?.rain?.lastMm ?? 0) > 0;

  const rooms = station.rooms.map((room) => ({
    ...room,
    advice: adviseRoom(room, station.outdoor, { rainNow })
  }));

  // On raisonne sur la pièce la plus chargée en eau : c'est elle qu'il faut assécher.
  const indoorAHs = rooms.map((r) => r.advice.indoorAH).filter((v) => v != null);
  const referenceAH = indoorAHs.length ? Math.max(...indoorAHs) : null;
  const timeline = buildTimeline(forecast?.hours, referenceAH, station.outdoor, nowMs);

  return {
    stationName: station.stationName,
    rooms,
    outdoor: station.outdoor,
    house: houseVerdict(rooms),
    rainNow,
    bestWindow: bestWindow(timeline, { nowMs }),
    timeline: timeline.slice(0, 12),
    weather: forecast?.current ?? null,
    presence,
    lastUpdate: new Date(nowMs).toISOString()
  };
}
