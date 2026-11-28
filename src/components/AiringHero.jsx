import React, { useEffect, useState } from 'react';
import { CheckCircle, XCircle, PauseCircle, Timer, AlertTriangle, Clock, BellRing } from 'lucide-react';

// Bloc « quoi faire maintenant » : la première chose visible en arrivant (surtout sur mobile).

const TIMER_KEY = 'airing-timer';
const STALE_MS = 30 * 60 * 1000; // un minuteur fini depuis plus de 30 min est oublié

const hhmm = (ms) => new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const mmss = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const fmt1 = (v) => v.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function loadTimer() {
  try {
    const timer = JSON.parse(localStorage.getItem(TIMER_KEY));
    return timer && Date.now() - timer.endAt < STALE_MS ? timer : null;
  } catch {
    return null;
  }
}

function useAiringTimer() {
  const [timer, setTimer] = useState(loadTimer);
  const [tick, setTick] = useState(() => Date.now());

  useEffect(() => {
    if (!timer) return undefined;
    const id = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [timer]);

  const start = (minutes) => {
    const now = Date.now();
    const next = { startAt: now, endAt: now + minutes * 60 * 1000, minutes };
    try {
      localStorage.setItem(TIMER_KEY, JSON.stringify(next));
    } catch {
      // stockage indisponible : le minuteur marche quand même tant que la page reste ouverte
    }
    setTick(now);
    setTimer(next);
  };

  const stop = () => {
    try {
      localStorage.removeItem(TIMER_KEY);
    } catch {
      // rien à faire
    }
    setTimer(null);
  };

  return { timer, tick, start, stop };
}

function temperatureHint(t) {
  if (t == null) return null;
  const r = t.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
  if (t <= 5) return `${r}° dehors : ouvre en grand, mais pas plus longtemps`;
  if (t >= 15) return `${r}° dehors : tu peux laisser ouvert sans souci`;
  return `${r}° dehors`;
}

function Warnings({ rooms }) {
  // Une ligne par alerte, avec les pièces concernées (au lieu de répéter la même phrase)
  const byWarning = new Map();
  rooms.forEach((r) => r.advice.warnings.forEach((w) => byWarning.set(w, [...(byWarning.get(w) ?? []), r.name])));
  return [...byWarning].map(([w, names]) => (
    <p key={w} className="hero-warning">
      <AlertTriangle size={16} /> {rooms.length > 1 ? `${names.join(', ')} : ${w.charAt(0).toLowerCase()}${w.slice(1)}` : w}
    </p>
  ));
}

function RunningTimer({ timer, tick, stop }) {
  const remaining = timer.endAt - tick;
  const done = remaining <= 0;

  useEffect(() => {
    if (done) navigator.vibrate?.([300, 150, 300, 150, 300]);
  }, [done]);

  if (done) {
    return (
      <div className="hero hero-alarm" role="alert">
        <p className="hero-kicker"><BellRing size={20} /> C'est l'heure</p>
        <h2 className="hero-title">Referme</h2>
        <p className="hero-sub">Les {timer.minutes} min sont passées.</p>
        <button className="hero-cta" onClick={stop}>C'est fermé</button>
      </div>
    );
  }

  const progress = 1 - remaining / (timer.minutes * 60 * 1000);
  return (
    <div className="hero hero-running">
      <p className="hero-kicker"><Timer size={20} /> Fenêtres ouvertes</p>
      <h2 className="hero-title hero-countdown">{mmss(remaining)}</h2>
      <p className="hero-sub">Referme à {hhmm(timer.endAt)}</p>
      <div className="hero-progress"><div style={{ width: `${Math.min(100, progress * 100)}%` }} /></div>
      <button className="hero-secondary" onClick={stop}>Arrêter le minuteur</button>
    </div>
  );
}

export default function AiringHero({ house, bestWindow, rooms, outdoorTemperature, now }) {
  const { timer, tick, start, stop } = useAiringTimer();
  const multiple = rooms.length > 1;

  if (timer) return <RunningTimer timer={timer} tick={tick} stop={stop} />;

  if (house.action === 'OUVRIR') {
    const nowGain = rooms.find((r) => r.name === house.room)?.advice.gain ?? null;
    const laterIsBetter = bestWindow && nowGain != null && bestWindow.gain - nowGain >= 1.5 && house.level !== 'high';
    const hint = temperatureHint(outdoorTemperature);
    return (
      <div className="hero hero-open">
        <p className="hero-kicker"><CheckCircle size={20} /> Ouvre les fenêtres</p>
        <h2 className="hero-title">{house.durationMin} min</h2>
        <p className="hero-sub">
          jusqu'à {hhmm(now.getTime() + house.durationMin * 60 * 1000)}
          {hint && <> · {hint}</>}
        </p>
        <button className="hero-cta" onClick={() => start(house.durationMin)}>
          <Timer size={20} /> J'ouvre, lance le minuteur
        </button>
        <p className="hero-reason">
          {multiple && house.room && <strong>{house.room} · </strong>}
          {house.reason}
          {house.roomsToOpen?.length > 1 && <> (aussi : {house.roomsToOpen.filter((r) => r !== house.room).join(', ')})</>}
        </p>
        {laterIsBetter && (
          <p className="hero-reason hero-reason-inline"><Clock size={14} /> Encore mieux vers {bestWindow.hour} h ({bestWindow.durationMin} min)</p>
        )}
        <Warnings rooms={rooms} />
      </div>
    );
  }

  const waiting = house.action === 'ATTENDRE';
  const Icon = waiting ? PauseCircle : XCircle;
  return (
    <div className={`hero ${waiting ? 'hero-wait' : 'hero-closed'}`}>
      <p className="hero-kicker"><Icon size={20} /> {waiting ? 'Attends un peu' : 'Garde fermé'}</p>
      {bestWindow ? (
        <>
          <h2 className="hero-title hero-title-sm">Vers {bestWindow.hour} h</h2>
          <p className="hero-sub">
            meilleur moment pour aérer : {bestWindow.durationMin} min ({fmt1(bestWindow.gain)} g/m³ plus sec dehors)
          </p>
        </>
      ) : (
        <h2 className="hero-title hero-title-sm">Rien à faire</h2>
      )}
      <p className="hero-reason">
        {multiple && house.room && <strong>{house.room} · </strong>}
        {house.reason}
      </p>
      <Warnings rooms={rooms} />
    </div>
  );
}
