import { describe, it, expect } from 'vitest';
import { absoluteHumidity, adviseRoom, houseVerdict, buildTimeline, bestWindow, airingMinutes } from './ventilation.js';

const room = (over = {}) => ({ name: 'Salon', temperature: 20, humidity: 55, co2: 600, ...over });
const HOUR = 3600 * 1000;

describe('absoluteHumidity', () => {
  it('matches reference values', () => {
    expect(absoluteHumidity(20, 50)).toBeCloseTo(8.6, 1);
    expect(absoluteHumidity(5, 90)).toBeCloseTo(6.1, 1);
  });

  it('returns null when a measure is missing', () => {
    expect(absoluteHumidity(null, 50)).toBeNull();
    expect(absoluteHumidity(20, null)).toBeNull();
  });
});

describe('adviseRoom', () => {
  const coldDryOutside = { temperature: 5, humidity: 80 }; // ≈ 5,4 g/m³
  const warmWetOutside = { temperature: 18, humidity: 95 }; // ≈ 14,6 g/m³

  it('opens on high humidity when outside air is drier', () => {
    const a = adviseRoom(room({ humidity: 72 }), coldDryOutside);
    expect(a.action).toBe('OUVRIR');
    expect(a.level).toBe('high');
    expect(a.why).toBe('humidity');
    expect(a.warnings).toHaveLength(1); // > 70 % → moisissures
    expect(a.durationMin).toBe(5); // 5 °C dehors → aération flash
  });

  it('keeps closed on high humidity when outside air is wetter', () => {
    const a = adviseRoom(room({ humidity: 70 }), warmWetOutside);
    expect(a.action).toBe('FERMER');
    expect(a.gain).toBeLessThan(0);
  });

  it('always opens on very high CO2, even if it raises humidity or rains', () => {
    const a = adviseRoom(room({ co2: 1600 }), warmWetOutside, { rainNow: true });
    expect(a.action).toBe('OUVRIR');
    expect(a.why).toBe('co2');
    expect(a.level).toBe('high');
  });

  it('waits while it rains', () => {
    expect(adviseRoom(room({ humidity: 72 }), coldDryOutside, { rainNow: true }).action).toBe('ATTENDRE');
  });

  it('does not invent outdoor values when the outdoor module is missing', () => {
    const a = adviseRoom(room({ humidity: 72 }), null);
    expect(a.action).toBe('ATTENDRE');
    expect(a.gain).toBeNull();
  });

  it('flags an unavailable indoor sensor', () => {
    expect(adviseRoom(room({ temperature: null }), coldDryOutside).action).toBe('INCONNU');
  });

  it('does not recommend airing an already dry room', () => {
    expect(adviseRoom(room({ humidity: 30 }), coldDryOutside).why).toBe('dry');
  });
});

describe('airingMinutes', () => {
  it('is a 5 min flash when it is cold', () => {
    expect(airingMinutes(-2)).toBe(5);
    expect(airingMinutes(5)).toBe(5);
  });

  it('allows 30 min from 15 °C', () => {
    expect(airingMinutes(15)).toBe(30);
    expect(airingMinutes(22)).toBe(30);
  });

  it('ramps up linearly in between, rounded to 5 min', () => {
    expect(airingMinutes(8)).toBe(15);
    expect(airingMinutes(10)).toBe(20);
    expect(airingMinutes(12)).toBe(25);
  });

  it('defaults to 10 min without an outdoor measure', () => {
    expect(airingMinutes(null)).toBe(10);
  });
});

describe('houseVerdict', () => {
  it('picks the room that most needs airing', () => {
    const outdoor = { temperature: 5, humidity: 80 };
    const rooms = [room({ name: 'Salon', humidity: 55 }), room({ name: 'Chambre', humidity: 74 })].map((r) => ({
      ...r,
      advice: adviseRoom(r, outdoor)
    }));
    const v = houseVerdict(rooms);
    expect(v.action).toBe('OUVRIR');
    expect(v.room).toBe('Chambre');
    expect(v.roomsToOpen).toContain('Chambre');
  });
});

describe('buildTimeline + bestWindow', () => {
  // 14 h heure locale (Europe/Paris, UTC+1 en novembre)
  const now = Date.parse('2026-11-28T13:00:00Z');
  const hours = Array.from({ length: 12 }, (_, i) => ({
    ts: now + i * HOUR,
    hour: 14 + i,
    temperature: 10,
    humidity: i === 3 ? 60 : 90, // 17 h nettement plus sec
    precipProb: i === 5 ? 80 : 10,
    precip: 0
  }));

  it('recalibrates the forecast on the measured outdoor value', () => {
    const outdoorNow = { temperature: 10, humidity: 80 }; // plus sec que la prévision à 90 %
    const timeline = buildTimeline(hours, 12, outdoorNow, now);
    expect(timeline[0].outdoorAH).toBeCloseTo(absoluteHumidity(10, 80), 1);
  });

  it('finds the driest dry hour in the day', () => {
    const timeline = buildTimeline(hours, 12, null, now);
    const best = bestWindow(timeline, { nowMs: now });
    expect(best.hour).toBe(17);
  });

  it('ignores rainy hours and night hours', () => {
    const rainyBest = hours.map((h, i) => (i === 5 ? { ...h, humidity: 40 } : h));
    const best = bestWindow(buildTimeline(rainyBest, 12, null, now), { nowMs: now });
    expect(best.hour).not.toBe(19);
    expect(best.hour).toBeLessThan(22);
  });
});
