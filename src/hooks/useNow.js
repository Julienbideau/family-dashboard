import { useEffect, useState } from 'react';

// Heure courante, rafraîchie régulièrement (horloge, poubelles…).
export function useNow(intervalMs = 15000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
