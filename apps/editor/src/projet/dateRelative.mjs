// "il y a 5 minutes", "hier": the date of a project in the list.
const formateur = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });

const UNITES = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
];

export function dateRelative(modifieLe, maintenant = Date.now()) {
  const secondes = Math.round((maintenant - modifieLe) / 1000);
  // Under a minute (or a clock a little ahead): "à l'instant".
  if (secondes < 60) return 'à l’instant';
  for (const [unite, duree] of UNITES) {
    if (secondes >= duree) return formateur.format(-Math.floor(secondes / duree), unite);
  }
  return 'à l’instant';
}
