const STATE_KEY = 'netatmo_oauth_state';
export const NETATMO_SCOPES = 'read_station read_camera';
export const netatmoRedirectUri = () => `${window.location.origin}/netatmo-callback`;

// Envoie l'utilisateur sur Netatmo pour autoriser l'app (à faire une seule fois).
export function startNetatmoConnect() {
  const clientId = import.meta.env.VITE_NETATMO_CLIENT_ID;
  if (!clientId) throw new Error('VITE_NETATMO_CLIENT_ID non configuré');

  const state = crypto.randomUUID();
  sessionStorage.setItem(STATE_KEY, state);

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: netatmoRedirectUri(),
    scope: NETATMO_SCOPES,
    state
  });
  window.location.href = `https://api.netatmo.com/oauth2/authorize?${params}`;
}

export function consumeNetatmoState(state) {
  const expected = sessionStorage.getItem(STATE_KEY);
  sessionStorage.removeItem(STATE_KEY);
  return Boolean(expected) && expected === state;
}
