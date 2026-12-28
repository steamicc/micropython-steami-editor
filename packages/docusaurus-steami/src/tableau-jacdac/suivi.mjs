// Les modules Jacdac de la carte, lus dans sa mémoire pendant que son programme tourne : une seule
// liaison pour la page, qui partage le port USB avec le reste.
import { useEffect, useSyncExternalStore } from 'react';
import { carte } from '@steamicc/board-connection/carte';
import { creerLienJacdac } from '@steamicc/board-connection/jacdac-lien';
import { creerModulesJacdac } from '@steamicc/board-connection/jacdac-modules';

const AUCUN = [];
const table = creerModulesJacdac();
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
  surDepart: table.repartir,
  surEtat: dire,
});

/** { modules, actif } ; libre : la carte ne reçoit pas de programme, la lire ne gêne rien. */
export function useSuivi({ connectee, libre }) {
  const modules = useSyncExternalStore(
    table.abonner,
    () => table.modules,
    () => AUCUN,
  );
  const enMarche = useSyncExternalStore(
    abonnerActif,
    () => actif,
    () => null,
  );
  useEffect(() => {
    if (!connectee || !libre) return undefined;
    lien.demarrer();
    return lien.arreter;
  }, [connectee, libre]);
  // Une autre carte, ou un autre programme installé d'ici.
  useEffect(() => {
    if (connectee && libre) return;
    table.vider();
    dire(null);
  }, [connectee, libre]);
  return { modules, actif: enMarche };
}
