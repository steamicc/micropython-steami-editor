// Where « Essayer » runs the program: in the simulator ('simulateur') or on the board
// ('carte'). Pure: App.jsx tells the events. The state: cible; possibles: { simulateur,
// carte }, what this page can do (an isolated page, a browser with WebUSB). The output and
// the curves that show are those of the target.
//
// A board connected becomes the target. Unplugged, or after « Déconnecter », it stays so:
// « Essayer » asks for a board, and what it printed stays in sight. Only the student goes
// back to the simulator: going back by itself would run the next program there unnoticed.

// connectee: whether a board already is.
export function cibleInitiale(possibles, connectee = false) {
  const cible = connectee || !possibles.simulateur ? 'carte' : 'simulateur';
  return { cible, possibles };
}

// evenement: { type: 'branchee' } or { type: 'choisie', cible }.
export function cibleSuivante(etat, evenement) {
  switch (evenement.type) {
    case 'branchee':
      return etat.cible === 'carte' ? etat : { ...etat, cible: 'carte' };
    case 'choisie':
      return etat.possibles[evenement.cible] && etat.cible !== evenement.cible
        ? { ...etat, cible: evenement.cible }
        : etat;
    default:
      throw new RangeError(`Unknown event: ${evenement.type}`);
  }
}
