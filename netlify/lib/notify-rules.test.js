import { describe, it, expect } from 'vitest';
import { decideNotifications, netatmoDisconnectedNotification, localHour } from './notify-rules.js';
import { adviseRoom } from './ventilation.js';

const outdoor = { temperature: 5, humidity: 80 };
const withAdvice = (rooms) => rooms.map((r) => ({ ...r, advice: adviseRoom(r, outdoor) }));
const afternoon = Date.parse('2026-11-28T14:00:00Z'); // 15 h à Paris
const night = Date.parse('2026-11-28T23:30:00Z'); // 0 h 30 à Paris

const humidReport = (presence = { available: false }) => ({
  rooms: withAdvice([{ name: 'Chambre', temperature: 19, humidity: 74, co2: 700 }]),
  presence
});

describe('localHour', () => {
  it('uses Paris time', () => {
    expect(localHour(afternoon)).toBe(15);
  });
});

describe('decideNotifications', () => {
  it('notifies when a humid room can be dried', () => {
    const { toSend, state } = decideNotifications(humidReport(), {}, afternoon);
    expect(toSend).toHaveLength(1);
    expect(toSend[0].title).toBe('Bon moment pour aérer');
    expect(toSend[0].message).toContain('Chambre 74 %');
    expect(state.humidity).toBe(afternoon);
  });

  it('respects the humidity cooldown', () => {
    const { state } = decideNotifications(humidReport(), {}, afternoon);
    expect(decideNotifications(humidReport(), state, afternoon + 60 * 60 * 1000).toSend).toHaveLength(0);
    expect(decideNotifications(humidReport(), state, afternoon + 5 * 60 * 60 * 1000).toSend).toHaveLength(1);
  });

  it('stays silent at night', () => {
    const result = decideNotifications(humidReport(), {}, night);
    expect(result.toSend).toHaveLength(0);
    expect(result.skipped).toBe('quiet_hours');
  });

  it('stays silent when nobody is home', () => {
    const result = decideNotifications(humidReport({ available: true, someoneHome: false, people: [] }), {}, afternoon);
    expect(result.skipped).toBe('nobody_home');
  });

  it('sends a high-priority alert per room on very high CO2', () => {
    const report = {
      rooms: withAdvice([
        { name: 'Chambre', temperature: 20, humidity: 50, co2: 1700 },
        { name: 'Salon', temperature: 20, humidity: 50, co2: 600 }
      ]),
      presence: { available: true, someoneHome: true, people: [] }
    };
    const { toSend, state } = decideNotifications(report, {}, afternoon);
    expect(toSend).toHaveLength(1);
    expect(toSend[0].title).toBe('Aère : Chambre');
    expect(toSend[0].priority).toBe(4);
    expect(state['co2:Chambre']).toBe(afternoon);
  });
});

describe('netatmoDisconnectedNotification', () => {
  it('warns at most once a day', () => {
    const first = netatmoDisconnectedNotification({}, afternoon);
    expect(first.toSend).toHaveLength(1);
    expect(netatmoDisconnectedNotification(first.state, afternoon + 3600 * 1000).toSend).toHaveLength(0);
  });
});
