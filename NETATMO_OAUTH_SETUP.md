# Netatmo, aération et notifications

## Connexion Netatmo : une seule fois

Les tokens Netatmo sont stockés **côté serveur** (Netlify Blobs, store `netatmo`).
Tu cliques une fois sur « Connecter Netatmo » dans le dashboard ; ensuite le serveur
renouvelle tout seul l'access token (valable 3 h) et enregistre à chaque fois le
**nouveau** refresh token renvoyé par Netatmo. Les tokens ne passent jamais par le navigateur.

Pourquoi l'ancienne version demandait de se reconnecter chaque jour : chaque navigateur
gardait ses propres tokens et réutilisait un refresh token que Netatmo avait déjà
remplacé, donc refusé.

Scopes demandés : `read_station` (station météo) et `read_camera` (présence via
Netatmo Security, caméra intérieure avec reconnaissance des visages). Sans caméra,
la présence est simplement ignorée.

## Configuration

1. Sur [dev.netatmo.com](https://dev.netatmo.com) > My apps, déclarer les Redirect URI :
   - `https://<ton-site>.netlify.app/netatmo-callback`
   - `http://localhost:8888/netatmo-callback` (dev avec `netlify dev`)
2. Variables d'environnement Netlify (voir `.env.example`) :
   - `APP_SECRET_CODE`, `NETATMO_CLIENT_ID`, `NETATMO_CLIENT_SECRET`, `VITE_NETATMO_CLIENT_ID`
   - `NTFY_TOPIC` pour les notifications (optionnel)
   - `HOME_LAT` / `HOME_LON` (optionnel, sinon la position de la station Netatmo)
3. Ouvrir le dashboard, entrer le code familial, cliquer « Connecter Netatmo ».

Si Netatmo révoque la connexion (changement de mot de passe, client secret régénéré…),
le dashboard réaffiche le bouton et, si ntfy est configuré, une notif te prévient (max 1 par jour).

## Conseil d'aération

Logique dans `netlify/lib/ventilation.js` (testée dans `ventilation.test.js`). Le critère
principal est l'**humidité absolue** (g/m³) : ouvrir n'assèche que si l'air dehors
contient moins d'eau que l'air dedans.

| Situation | Conseil |
| --- | --- |
| CO₂ ≥ 1400 ppm | Ouvrir, même s'il pleut |
| Pluie en cours | Attendre |
| Humidité ≥ 65 % et dehors plus sec d'au moins 2 g/m³ | Ouvrir (priorité haute) |
| Humidité ≥ 65 % mais dehors aussi humide | Garder fermé, ouvrir n'aiderait pas |
| CO₂ ≥ 1000 ppm | Ouvrir |
| Humidité ≥ 60 % et dehors plus sec d'au moins 1 g/m³ | Bon moment pour assécher |
| Humidité < 35 % | Garder fermé |

Durée conseillée (fenêtres grandes ouvertes) selon la température dehors : **5 min jusqu'à 5 °C**,
**30 min à partir de 15 °C**, progression linéaire entre les deux arrondie à 5 min
(8 °C → 15 min, 10 °C → 20 min, 12 °C → 25 min). Réglage : `AIRING` dans `ventilation.js`.
Les prévisions Open-Meteo (recalées sur la mesure du module extérieur) donnent le
**meilleur créneau de la journée** (7h-22h, sans pluie), avec sa propre durée.

Sur le dashboard (pensé mobile d'abord), le bloc du haut dit quoi faire : « Ouvre 15 min,
jusqu'à 11:48 » avec un bouton qui lance un minuteur (il survit au rechargement de la page,
et le téléphone vibre quand il faut refermer). Le détail par pièce et la frise sont en dessous.

## Notifications (ntfy)

1. Installer l'app **ntfy** (iOS / Android) et s'abonner à un topic au nom long et
   impossible à deviner (sur ntfy.sh, qui connaît le topic peut lire les messages).
2. Mettre ce nom dans `NTFY_TOPIC` sur Netlify.
3. La fonction planifiée `notify` tourne toutes les 15 min :
   - CO₂ ≥ 1400 ppm dans une pièce → alerte (max 1/h par pièce)
   - pièce ≥ 65 % et air dehors nettement plus sec → « Bon moment pour aérer » (max 1 toutes les 4 h)
   - rien entre 22h et 7h, rien si la caméra indique que personne n'est à la maison
4. Test : `POST /.netlify/functions/notify-test` avec le header `x-app-secret` envoie une
   notif de test et renvoie ce que les règles enverraient à l'instant.

Réglages dans `netlify/lib/notify-rules.js`.
