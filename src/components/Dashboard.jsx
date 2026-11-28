import React, { useCallback, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import ClimateCard from './ClimateCard';
import TransportCard from './TransportCard';
import { usePolling } from '../hooks/usePolling';
import { useNow } from '../hooks/useNow';
import { useOnline } from '../hooks/useOnline';
import { startNetatmoConnect } from '../lib/netatmoConnect';
import { nextTrashCollection } from '../lib/trash';
import { weatherInfo } from '../lib/weather';
import { Trash2, Clock, LogOut, RefreshCw, Wifi, WifiOff, Users, UserX, Link2 } from 'lucide-react';

const formatTime = (date) => date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const formatDate = (date) => date.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

function Presence({ presence }) {
  if (!presence?.available) return null;
  const home = presence.people.filter((p) => p.home).map((p) => p.name);
  return presence.someoneHome ? (
    <span className="status presence-home"><Users size={16} /> À la maison : {home.join(', ')}</span>
  ) : (
    <span className="status presence-away"><UserX size={16} /> Personne à la maison</span>
  );
}

const Dashboard = () => {
  const { logout, secureApiCall } = useAuth();
  const now = useNow();
  const isOnline = useOnline();
  const [report, setReport] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | ok | netatmo | error
  const [errorMessage, setErrorMessage] = useState(null);
  const [connectError, setConnectError] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdate, setLastUpdate] = useState(null);

  const loadClimate = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const data = await secureApiCall('/get-climate');
      setReport(data.data);
      setStatus('ok');
      setLastUpdate(new Date());
    } catch (err) {
      console.error('Erreur climat:', err);
      setErrorMessage(err.message);
      setStatus(err.code === 'netatmo_auth_required' ? 'netatmo' : 'error');
    } finally {
      setIsRefreshing(false);
    }
  }, [secureApiCall]);

  usePolling(loadClimate, 5 * 60 * 1000);

  const connectNetatmo = () => {
    try {
      startNetatmoConnect();
    } catch (err) {
      setConnectError(err.message);
    }
  };

  const trash = nextTrashCollection(now);
  const weather = weatherInfo(report?.weather?.weatherCode);
  const outdoorTemp = report?.outdoor?.temperature ?? report?.weather?.temperature;

  return (
    <div className="dashboard">
      <div className="dashboard-header">
        <div className="header-left">
          <div className="clock">
            <span className="clock-time">{formatTime(now)}</span>
            <span className="clock-date">{formatDate(now)}</span>
          </div>
          {report && (
            <div className="weather-now" title={weather.label}>
              <weather.Icon className="weather-icon" />
              {outdoorTemp != null && <span>{Math.round(outdoorTemp)}°</span>}
            </div>
          )}
        </div>
        <div className="header-right">
          <div className="status-bar">
            <Presence presence={report?.presence} />
            {isOnline ? (
              <span className="status online"><Wifi size={16} /> En ligne</span>
            ) : (
              <span className="status offline"><WifiOff size={16} /> Hors ligne</span>
            )}
            {lastUpdate && (
              <span className="last-update"><Clock size={14} /> Mesures de {formatTime(lastUpdate)}</span>
            )}
          </div>
          <div className="header-actions">
            <button onClick={loadClimate} className="refresh-button" disabled={isRefreshing} aria-label="Rafraîchir">
              <RefreshCw className={isRefreshing ? 'spinning' : ''} />
            </button>
            <button onClick={logout} className="logout-button" aria-label="Déconnexion">
              <LogOut />
            </button>
          </div>
        </div>
      </div>

      <div className="dashboard-grid">
        <div className="widget widget-large">
          {status === 'netatmo' ? (
            <div className="error-state">
              <Link2 size={40} />
              <p>Netatmo n'est pas connecté.</p>
              <p className="hint">À faire une seule fois : le serveur garde ensuite la connexion active tout seul.</p>
              <button onClick={connectNetatmo} className="auth-button">Connecter Netatmo</button>
              {connectError && <p className="hint">{connectError}</p>}
            </div>
          ) : report ? (
            <>
              {status === 'error' && <p className="stale-warning">Dernière mise à jour échouée, affichage des mesures précédentes.</p>}
              <ClimateCard report={report} now={now} />
            </>
          ) : status === 'error' ? (
            <div className="error-state">
              <p>Impossible de charger les mesures</p>
              {errorMessage && <p className="hint">{errorMessage}</p>}
              <button onClick={loadClimate} className="retry-button">Réessayer</button>
            </div>
          ) : (
            <div className="loading-state">
              <RefreshCw className="spinning" />
              <p>Chargement des mesures…</p>
            </div>
          )}
        </div>

        <div className="side-column">
          {trash && (
            <div className="widget widget-trash">
              <div className="widget-header">
                <Trash2 />
                <h3>Collecte des déchets</h3>
              </div>
              <div className="widget-content">
                <div className="trash-info">
                  <p className="next-collection"><strong>{trash.dayName}</strong></p>
                  <p className="collection-type">{trash.type}</p>
                  <p className="days-remaining">{trash.when}</p>
                </div>
                <div className={`trash-icon ${trash.className}`}>
                  <Trash2 size={40} />
                </div>
              </div>
            </div>
          )}

          <div className="widget widget-transport">
            <TransportCard />
          </div>
        </div>
      </div>

      <style>{`
        .dashboard {
          min-height: 100vh;
          background: linear-gradient(135deg, #f5f7fa 0%, #c3cfe2 100%);
          padding: 20px;
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
        }

        .dashboard-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 20px;
          margin-bottom: 20px;
          background: white;
          padding: 16px 24px;
          border-radius: 15px;
          box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
        }

        .header-left { display: flex; align-items: center; gap: 28px; }
        .clock { display: flex; flex-direction: column; }
        .clock-time { font-size: 44px; font-weight: 300; line-height: 1; color: #1a202c; }
        .clock-date { font-size: 15px; color: #4a5568; margin-top: 4px; }
        .clock-date::first-letter { text-transform: uppercase; }
        .weather-now { display: flex; align-items: center; gap: 8px; font-size: 32px; font-weight: 300; color: #2d3748; }
        .weather-icon { width: 44px; height: 44px; color: #d69e2e; }

        .header-right { display: flex; align-items: center; gap: 16px; }
        .status-bar { display: flex; align-items: center; flex-wrap: wrap; justify-content: flex-end; gap: 10px; }
        .status { display: flex; align-items: center; gap: 5px; font-size: 12px; padding: 4px 10px; border-radius: 20px; }
        .status.online { background: #c6f6d5; color: #22543d; }
        .status.offline { background: #fed7d7; color: #742a2a; }
        .status.presence-home { background: #e9d8fd; color: #44337a; }
        .status.presence-away { background: #e2e8f0; color: #4a5568; }
        .last-update { display: flex; align-items: center; gap: 5px; font-size: 12px; color: #718096; }

        .header-actions { display: flex; gap: 8px; }
        .refresh-button, .logout-button {
          display: flex; align-items: center; padding: 8px 12px; border: none; border-radius: 8px; cursor: pointer;
        }
        .refresh-button { background: #edf2f7; color: #4a5568; }
        .refresh-button:disabled { opacity: 0.5; cursor: not-allowed; }
        .logout-button { background: #fed7d7; color: #742a2a; }

        .spinning { animation: spin 1s linear infinite; }
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }

        .dashboard-grid { display: grid; grid-template-columns: minmax(0, 2fr) minmax(280px, 1fr); gap: 20px; align-items: start; }
        .side-column { display: flex; flex-direction: column; gap: 20px; }

        .widget { background: white; border-radius: 15px; padding: 20px; box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1); }
        .widget-transport { padding: 0; background: transparent; box-shadow: none; }

        .widget-header { display: flex; align-items: center; gap: 10px; margin-bottom: 15px; padding-bottom: 15px; border-bottom: 2px solid #f0f0f0; }
        .widget-header h3 { margin: 0; font-size: 18px; color: #2d3748; }
        .widget-content { padding-top: 10px; }

        .loading-state, .error-state {
          display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px;
          padding: 40px; color: #4a5568; text-align: center;
        }
        .error-state p { margin: 0; }
        .hint { font-size: 13px; color: #718096; }
        .stale-warning { margin: 0 0 12px; padding: 8px 12px; border-radius: 8px; background: #fffaf0; color: #7b341e; font-size: 13px; }

        .retry-button, .auth-button {
          margin-top: 12px; padding: 10px 22px; color: white; border: none; border-radius: 8px;
          cursor: pointer; font-size: 15px; font-weight: 600;
        }
        .retry-button { background: #4299e1; }
        .auth-button { background: #38a169; }

        .widget-trash .widget-content { display: flex; justify-content: space-between; align-items: center; }
        .trash-info p { margin: 5px 0; }
        .next-collection { font-size: 20px; color: #2d3748; }
        .collection-type { color: #4a5568; font-size: 14px; }
        .days-remaining { color: #718096; font-size: 13px; }
        .trash-icon { padding: 15px; border-radius: 50%; }
        .trash-icon.jaune { background: #fef08a; color: #854d0e; }
        .trash-icon.menagers { background: #e2e8f0; color: #1a202c; }

        @media (max-width: 900px) {
          .dashboard { padding: 10px; }
          .dashboard-header { flex-direction: column; align-items: flex-start; }
          .header-right { width: 100%; justify-content: space-between; }
          .status-bar { justify-content: flex-start; }
          .dashboard-grid { grid-template-columns: 1fr; }
        }

        /* Téléphone : en-tête réduit pour que le bloc d'action soit visible sans scroller */
        @media (max-width: 600px) {
          .dashboard { padding: 8px; }
          .dashboard-header { flex-direction: row; flex-wrap: wrap; align-items: center; padding: 10px 14px; margin-bottom: 10px; gap: 8px 10px; }
          .header-right { display: contents; }
          .header-actions { margin-left: auto; }
          .status-bar { order: 3; width: 100%; justify-content: flex-start; }
          .status-bar:empty { display: none; }
          .header-left { gap: 14px; }
          .clock-time { font-size: 28px; }
          .clock-date { font-size: 12px; }
          .weather-now { font-size: 22px; }
          .weather-icon { width: 28px; height: 28px; }
          .status.online, .last-update { display: none; }
          .status { font-size: 11px; padding: 3px 8px; }
          .refresh-button, .logout-button { padding: 8px; }
          .widget { padding: 14px; border-radius: 14px; }
          .widget-large { padding-top: 14px; }
        }
      `}</style>
    </div>
  );
};

export default Dashboard;
