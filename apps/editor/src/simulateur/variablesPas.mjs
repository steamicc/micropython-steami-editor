// The variables that a stop of the step by step shows, when a program has too many.

// max: how many are shown. Gives choisir(toutes): of all those of a stop, [[nom, texte]] in the
// order of the program, those to show, [[nom, texte, change]], in the same order. change: its
// text is not that of the stop before. The changed ones first take the room, then the others.
export function creerChoix(max) {
  let avant = new Map();
  return function choisir(toutes) {
    const dites = toutes.map(([nom, texte]) => [nom, texte, avant.get(nom) !== texte]);
    avant = new Map(toutes);
    let place = Math.max(0, max - dites.filter(([, , change]) => change).length);
    let changees = max;
    return dites.filter(([, , change]) => (change ? changees-- > 0 : place-- > 0));
  };
}
