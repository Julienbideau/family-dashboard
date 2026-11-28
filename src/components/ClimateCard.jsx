import React from 'react';
import { Wind, Home, TreePine, Droplets, Thermometer, Activity, AlertTriangle, Clock, CheckCircle, XCircle, PauseCircle, Umbrella } from 'lucide-react';
import './ClimateCard.css';

const fmt = (v, digits = 1) => (v == null ? '–' : v.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits }));

const ACTION = {
  OUVRIR: { label: 'Ouvre les fenêtres', Icon: CheckCircle, className: 'open' },
  FERMER: { label: 'Garde fermé', Icon: XCircle, className: 'close' },
  ATTENDRE: { label: 'Attends un peu', Icon: PauseCircle, className: 'wait' },
  INCONNU: { label: 'Pas de mesure', Icon: PauseCircle, className: 'wait' }
};

const humidityClass = (rh) => (rh == null ? '' : rh >= 70 ? 'bad' : rh >= 60 ? 'warn' : rh < 35 ? 'warn' : 'good');
const co2Class = (co2) => (co2 == null ? '' : co2 >= 1400 ? 'bad' : co2 >= 1000 ? 'warn' : 'good');
const gainClass = (gain) => (gain == null ? '' : gain >= 2 ? 'good' : gain >= 1 ? 'warn' : gain <= 0 ? 'bad' : '');

function Verdict({ house, bestWindow, rooms }) {
  const action = ACTION[house.action] ?? ACTION.INCONNU;
  const multipleRooms = rooms.length > 1;
  const nowGain = rooms.find((r) => r.name === house.room)?.advice.gain ?? null;
  const laterIsBetter = bestWindow && (nowGain == null || bestWindow.gain - nowGain >= 1.5);
  const warnings = [...new Set(rooms.flatMap((r) => r.advice.warnings.map((w) => (multipleRooms ? `${r.name} : ${w}` : w))))];

  return (
    <div className={`cc-verdict cc-${action.className}`}>
      <action.Icon className="cc-verdict-icon" />
      <div>
        <h3>{action.label}</h3>
        <p className="cc-verdict-reason">
          {multipleRooms && house.room && <strong>{house.room} · </strong>}
          {house.reason}
        </p>
        {house.action === 'OUVRIR' && (
          <p className="cc-verdict-tip">
            <Clock size={16} /> {house.durationMin} min suffisent, puis referme
            {house.roomsToOpen?.length > 1 && ` (${house.roomsToOpen.join(', ')})`}
          </p>
        )}
        {laterIsBetter && (
          <p className="cc-verdict-tip">
            <Clock size={16} /> Meilleur moment aujourd'hui : vers {bestWindow.hour} h ({fmt(bestWindow.gain)} g/m³ plus sec dehors)
          </p>
        )}
        {warnings.map((w) => (
          <p key={w} className="cc-verdict-warning">
            <AlertTriangle size={16} /> {w}
          </p>
        ))}
      </div>
    </div>
  );
}

function RoomTile({ room }) {
  const a = room.advice;
  const action = ACTION[a.action] ?? ACTION.INCONNU;
  return (
    <div className="cc-tile">
      <div className="cc-tile-head">
        <span className="cc-tile-name"><Home size={16} /> {room.name}</span>
        <span className={`cc-pill cc-${action.className}`}>{a.action === 'INCONNU' ? '—' : a.action.toLowerCase()}</span>
      </div>
      <div className="cc-measures">
        <span className={`cc-big ${humidityClass(room.humidity)}`}><Droplets size={18} />{room.humidity ?? '–'} %</span>
        <span className="cc-big"><Thermometer size={18} />{fmt(room.temperature)}°</span>
        {room.co2 != null && <span className={`cc-big ${co2Class(room.co2)}`}><Activity size={18} />{room.co2} <small>ppm</small></span>}
      </div>
      <div className="cc-sub">
        <span>{fmt(a.indoorAH)} g/m³</span>
        {a.gain != null && <span className={gainClass(a.gain)}>écart {a.gain > 0 ? '−' : '+'}{fmt(Math.abs(a.gain))} g/m³ dehors</span>}
      </div>
      <p className="cc-tile-reason">{a.reason}</p>
    </div>
  );
}

function OutdoorTile({ outdoor, weather }) {
  const temperature = outdoor?.temperature ?? weather?.temperature;
  const humidity = outdoor?.humidity ?? weather?.humidity;
  return (
    <div className="cc-tile cc-outdoor">
      <div className="cc-tile-head">
        <span className="cc-tile-name"><TreePine size={16} /> {outdoor?.name ?? 'Dehors (prévision)'}</span>
      </div>
      <div className="cc-measures">
        <span className="cc-big"><Droplets size={18} />{humidity ?? '–'} %</span>
        <span className="cc-big"><Thermometer size={18} />{fmt(temperature)}°</span>
      </div>
      <div className="cc-sub">
        {outdoor?.rain?.lastHourMm > 0 && <span><Umbrella size={14} /> {fmt(outdoor.rain.lastHourMm)} mm/h</span>}
        {outdoor?.wind?.speed != null && <span><Wind size={14} /> {outdoor.wind.speed} km/h</span>}
        {!outdoor && <span>Module extérieur indisponible</span>}
      </div>
    </div>
  );
}

function Timeline({ timeline }) {
  if (!timeline?.length) return null;
  const maxGain = Math.max(3, ...timeline.map((h) => Math.abs(h.gain ?? 0)));
  return (
    <div className="cc-timeline">
      <h4>Les 12 prochaines heures : gain d'humidité si tu ouvres</h4>
      <div className="cc-hours">
        {timeline.map((h) => {
          const rainy = (h.precipProb ?? 0) >= 40 || (h.precip ?? 0) >= 0.2;
          const height = h.gain == null ? 0 : Math.max(4, (Math.abs(h.gain) / maxGain) * 60);
          return (
            <div key={h.ts} className="cc-hour" title={`${h.hour} h : ${fmt(h.temperature)}°, ${h.humidity} %, pluie ${h.precipProb ?? 0} %`}>
              <div className="cc-bar-zone">
                <div className={`cc-bar ${rainy ? 'rain' : gainClass(h.gain)}`} style={{ height }} />
              </div>
              <span className="cc-hour-gain">{h.gain == null ? '' : fmt(h.gain)}</span>
              <span className="cc-hour-rain">{rainy ? <Umbrella size={12} /> : ' '}</span>
              <span className="cc-hour-temp">{Math.round(h.temperature)}°</span>
              <span className="cc-hour-label">{h.hour}h</span>
            </div>
          );
        })}
      </div>
      <p className="cc-legend">
        <span className="cc-dot good" /> ≥ 2 g/m³ : efficace <span className="cc-dot warn" /> 1–2 : modeste
        <span className="cc-dot bad" /> ≤ 0 : ça humidifie <span className="cc-dot rain" /> pluie
      </p>
    </div>
  );
}

const ClimateCard = ({ report }) => (
  <div className="cc">
    <div className="cc-header">
      <h2><Wind className="cc-header-icon" /> Aération</h2>
    </div>
    <Verdict house={report.house} bestWindow={report.bestWindow} rooms={report.rooms} />
    <div className="cc-tiles">
      {report.rooms.map((room) => <RoomTile key={room.id ?? room.name} room={room} />)}
      <OutdoorTile outdoor={report.outdoor} weather={report.weather} />
    </div>
    <Timeline timeline={report.timeline} />
  </div>
);

export default ClimateCard;
