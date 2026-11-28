import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import axios from 'axios';

const AuthContext = createContext();
const SECRET_KEY = 'family-dashboard-secret';
const API_URL = import.meta.env.VITE_API_URL || '/.netlify/functions';

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

// eslint-disable-next-line react-refresh/only-export-components
export const getStoredSecret = () => localStorage.getItem(SECRET_KEY);

// true = code bon, false = code refusé ; lève une erreur si le serveur est injoignable.
async function validateCode(code) {
  try {
    await axios.get(`${API_URL}/auth-check`, { headers: { 'x-app-secret': code } });
    return true;
  } catch (error) {
    if (error.response?.status === 401) return false;
    throw error;
  }
}

export const AuthProvider = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  // On ne "charge" que s'il y a un code mémorisé à revérifier.
  const [isLoading, setIsLoading] = useState(() => Boolean(getStoredSecret()));
  const [error, setError] = useState(null);
  const [secretCode, setSecretCode] = useState(null);

  useEffect(() => {
    // Anciennes versions : les tokens Netatmo étaient dans le navigateur.
    localStorage.removeItem('netatmo_tokens');

    const storedCode = getStoredSecret();
    if (!storedCode) return;

    validateCode(storedCode)
      .then((isValid) => {
        if (isValid) {
          setSecretCode(storedCode);
          setIsAuthenticated(true);
        } else {
          localStorage.removeItem(SECRET_KEY);
        }
      })
      .catch(() => {
        // Serveur injoignable : on garde la session (l'API reste protégée de toute façon).
        setSecretCode(storedCode);
        setIsAuthenticated(true);
      })
      .finally(() => setIsLoading(false));
  }, []);

  const login = async (code) => {
    setError(null);
    try {
      const isValid = await validateCode(code);
      if (!isValid) {
        setError('Code incorrect');
        return { success: false, error: 'Code incorrect' };
      }
      localStorage.setItem(SECRET_KEY, code);
      setSecretCode(code);
      setIsAuthenticated(true);
      return { success: true };
    } catch (err) {
      console.error('Erreur de connexion:', err);
      setError('Erreur de connexion');
      return { success: false, error: 'Erreur de connexion' };
    }
  };

  const logout = useCallback(() => {
    localStorage.removeItem(SECRET_KEY);
    setSecretCode(null);
    setIsAuthenticated(false);
    setError(null);
  }, []);

  // Appel API authentifié. Les erreurs portent `status` et `code` (ex. netatmo_auth_required).
  const secureApiCall = useCallback(
    async (endpoint, options = {}) => {
      if (!secretCode) throw new Error('Non authentifié');

      try {
        const response = await axios(`${API_URL}${endpoint}`, {
          ...options,
          headers: { ...options.headers, 'x-app-secret': secretCode }
        });
        return response.data;
      } catch (err) {
        const status = err.response?.status;
        const code = err.response?.data?.error;
        if (status === 401 && code === 'unauthorized') {
          logout();
        }
        const wrapped = new Error(err.response?.data?.message || err.message);
        wrapped.status = status;
        wrapped.code = code;
        throw wrapped;
      }
    },
    [secretCode, logout]
  );

  const value = { isAuthenticated, isLoading, error, login, logout, secureApiCall };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
