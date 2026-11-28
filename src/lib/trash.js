// Collectes hebdomadaires (jour 0 = dimanche).
const COLLECTIONS = [
  { day: 2, dayName: 'Mardi', type: 'Poubelle jaune', className: 'jaune' },
  { day: 3, dayName: 'Mercredi', type: 'Déchets ménagers', className: 'menagers' }
];

export function nextTrashCollection(now = new Date()) {
  for (let offset = 0; offset < 7; offset++) {
    const day = (now.getDay() + offset) % 7;
    const collection = COLLECTIONS.find((c) => c.day === day);
    if (collection) {
      const when = offset === 0 ? "Aujourd'hui" : offset === 1 ? 'Demain : sortir la poubelle ce soir' : `Dans ${offset} jours`;
      return { ...collection, days: offset, when };
    }
  }
  return null;
}
