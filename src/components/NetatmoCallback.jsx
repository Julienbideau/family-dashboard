import React, { useEffect, useRef, useState } from 'react';
import { getStoredSecret } from '../context/AuthContext';
import { consumeNetatmoState, netatmoRedirectUri } from '../lib/netatmoConnect';

const API_URL = import.meta.env.VITE_API_URL || '/.netlify/functions';

const boxStyle = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  height: '100vh',
  padding: '20px',
  textAlign: 'center'
};

function NetatmoCallback() {
  const [error, setError] = useState(null);
  const started = useRef(false); // StrictMode lance les effets deux fois : un code OAuth ne s'utilise qu'une fois

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const params = new URLSearchParams(window.location.search);
    const fail = (message) => setError(message);

    if (params.get('error')) return fail(`Netatmo a refusé l'accès (${params.get('error')})`);
    const code = params.get('code');
    if (!code) return fail("Code d'autorisation manquant");
    if (!consumeNetatmoState(params.get('state'))) return fail('Session expirée, relance la connexion depuis le dashboard');

    const secret = getStoredSecret();
    if (!secret) return fail("Connecte-toi d'abord au dashboard avec le code familial");

    fetch(`${API_URL}/netatmo-callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-app-secret': secret },
      body: JSON.stringify({ code, redirectUri: netatmoRedirectUri() })
    })
      .then(async (res) => {
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.message || `Erreur ${res.status}`);
        }
        window.location.replace('/');
      })
      .catch((err) => fail(err.message));
  }, []);

  if (error) {
    return (
      <div style={boxStyle}>
        <h2>Connexion Netatmo impossible</h2>
        <p>{error}</p>
        <button onClick={() => window.location.replace('/')} style={{ marginTop: 20, padding: '10px 20px', fontSize: 16, cursor: 'pointer' }}>
          Retour au dashboard
        </button>
      </div>
    );
  }

  return (
    <div style={boxStyle}>
      <h2>Connexion à Netatmo…</h2>
      <p>Enregistrement de l'autorisation, tu vas être redirigé.</p>
    </div>
  );
}

export default NetatmoCallback;
