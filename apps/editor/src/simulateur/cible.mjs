// Where « Essayer » runs the program: in the simulator ('simulateur') or on the board
// ('carte'). Pure: App.jsx tells the events. The state: cible; choisie: the student
// chose it, since the last connection of a board; possibles: { simulateur, carte }, what
// this page can do (an isolated page, a browser with WebUSB); montree: whose output and
// curves show. The same one, but for a board just unplugged: what it printed stays in sight
// until the next run.

// connectee: whether a board already is.
export function cibleInitiale(possibles, connectee = false) {
  const cible = connectee || !possibles.simulateur ? 'carte' : 'simulateur';
  return { cible, montree: cible, choisie: false, possibles };
}

// evenement: { type: 'branchee' }, 'debranchee', 'lancee' (a run) or
// { type: 'choisie', cible }.
export function cibleSuivante(etat, evenement) {
  const { possibles, choisie } = etat;
  switch (evenement.type) {
    case 'branchee':
      return { ...etat, cible: 'carte', montree: 'carte', choisie: false };
    case 'debranchee':
      return choisie || !possibles.simulateur ? etat : { ...etat, cible: 'simulateur' };
    case 'choisie':
      return possibles[evenement.cible]
        ? { ...etat, cible: evenement.cible, montree: evenement.cible, choisie: true }
        : etat;
    case 'lancee':
      return etat.montree === etat.cible ? etat : { ...etat, montree: etat.cible };
    default:
      throw new RangeError(`Unknown event: ${evenement.type}`);
  }
}
