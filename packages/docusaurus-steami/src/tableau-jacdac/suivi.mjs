// Les modules Jacdac de la carte, lus dans sa mémoire pendant que son programme tourne : une seule
// liaison pour la page, qui partage le port USB avec le reste.
import { useEffect, useSyncExternalStore } from 'react';
import { carte } from '@steamicc/board-connection/carte';
import { creerLienJacdac } from '@steamicc/board-connection/jacdac-lien';
import { creerModulesJacdac } from '@steamicc/board-connection/jacdac-modules';
import { creerAnnonce } from './logique.mjs';
import { creerHistorique } from './mesures.mjs';

const AUCUN = [];
const table = creerModulesJacdac();
const abonnes = new Set();
// Noté quelle que soit la vue : passer aux courbes ne perd rien.
export const historique = creerHistorique();
table.abonner(() => historique.noter(table.modules));
const annonce = creerAnnonce({
  dire() {
    historique.marcher(annonce.actif !== false);
    for (const fn of [...abonnes]) fn();
  },
});
function abonnerActif(fn) {
  abonnes.add(fn);
  return () => abonnes.delete(fn);
}

const lien = creerLienJacdac({
  acceder: carte.accederMemoire,
  surTrame: table.trame,
  surDepart: table.repartir,
  surEtat: annonce.noter,
});

/** { modules, actif, muet } ; libre : la carte ne reçoit pas de programme, la lire ne gêne rien. */
export function useSuivi({ connectee, libre }) {
  const modules = useSyncExternalStore(
    table.abonner,
    () => table.modules,
    () => AUCUN,
  );
  const muet = useSyncExternalStore(
    table.abonner,
    () => table.muet,
    () => false,
  );
  const enMarche = useSyncExternalStore(
    abonnerActif,
    () => annonce.actif,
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
    annonce.oublier();
  }, [connectee, libre]);
  return { modules, actif: enMarche, muet };
}
