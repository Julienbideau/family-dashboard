import { Sun, CloudSun, Cloud, CloudFog, CloudDrizzle, CloudRain, CloudSnow, CloudLightning } from 'lucide-react';

// Codes météo WMO (Open-Meteo) → icône + libellé.
export function weatherInfo(code) {
  if (code == null) return { Icon: Cloud, label: '' };
  if (code === 0) return { Icon: Sun, label: 'Ensoleillé' };
  if (code <= 2) return { Icon: CloudSun, label: 'Éclaircies' };
  if (code === 3) return { Icon: Cloud, label: 'Couvert' };
  if (code <= 48) return { Icon: CloudFog, label: 'Brouillard' };
  if (code <= 57) return { Icon: CloudDrizzle, label: 'Bruine' };
  if (code <= 67 || (code >= 80 && code <= 82)) return { Icon: CloudRain, label: 'Pluie' };
  if (code <= 77 || code === 85 || code === 86) return { Icon: CloudSnow, label: 'Neige' };
  return { Icon: CloudLightning, label: 'Orage' };
}
