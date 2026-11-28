import { useEffect, useRef } from 'react';

// Appelle `callback` tout de suite puis toutes les `intervalMs`.
// En pause quand l'onglet est caché (économise les appels), relance au retour.
export function usePolling(callback, intervalMs) {
  const saved = useRef(callback);
  useEffect(() => {
    saved.current = callback;
  });

  useEffect(() => {
    let id = null;
    const tick = () => saved.current();
    const start = () => {
      if (id == null) id = setInterval(tick, intervalMs);
    };
    const stop = () => {
      clearInterval(id);
      id = null;
    };
    const onVisibility = () => {
      if (document.hidden) {
        stop();
      } else {
        tick();
        start();
      }
    };

    tick();
    if (!document.hidden) start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [intervalMs]);
}
