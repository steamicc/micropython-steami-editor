// The Jacdac modules plugged on the board, while its program runs, wired to React. One link for
// the page: it shares the USB port with the console, and reads only while they show.
import { useEffect, useSyncExternalStore } from 'react';
import { carte } from '@steamicc/board-connection/carte';
import { creerLienJacdac } from '@steamicc/board-connection/jacdac-lien';
import { creerModulesJacdac } from '@steamicc/board-connection/jacdac-modules';

const table = creerModulesJacdac();
// null: nothing is known yet; whether frames come.
let actif = null;
const abonnes = new Set();
function dire(nouveau) {
  if (nouveau === actif) return;
  actif = nouveau;
  for (const fn of [...abonnes]) fn();
}
function abonnerActif(fn) {
  abonnes.add(fn);
  return () => abonnes.delete(fn);
}

const lien = creerLienJacdac({
  acceder: carte.accederMemoire,
  surTrame: table.trame,
  // The modules of another program announce themselves again at once.
  surDepart: table.vider,
  surEtat: dire,
});

// connectee: a board is. libre: nothing is being sent to it nor installed, which reading would slow.
// The last values stay from one showing to the next, as long as the board does.
export function useModulesJacdac({ connectee, libre }) {
  const modules = useSyncExternalStore(table.abonner, () => table.modules);
  const enMarche = useSyncExternalStore(abonnerActif, () => actif);
  useEffect(() => {
    if (!connectee || !libre) return undefined;
    lien.demarrer();
    return lien.arreter;
  }, [connectee, libre]);
  useEffect(() => {
    if (connectee) return;
    table.vider();
    dire(null);
  }, [connectee]);
  return { modules, actif: enMarche };
}
