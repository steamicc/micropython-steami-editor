// The Jacdac modules plugged on the board and the exchanges of its program, while it runs, wired to
// React. One link for the page: it shares the USB port with the console, and reads only while they show.
import { useEffect, useSyncExternalStore } from 'react';
import { carte } from '@steamicc/board-connection/carte';
import { creerLienJacdac } from '@steamicc/board-connection/jacdac-lien';
import { creerModulesJacdac } from '@steamicc/board-connection/jacdac-modules';
import { creerEchangesReels } from './echangesReels.mjs';

const table = creerModulesJacdac();
const echanges = creerEchangesReels({ modules: () => table.classes });
function vider() {
  table.vider();
  echanges.vider();
}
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
  surTrame(octets) {
    table.trame(octets); // first: it knows the modules
    echanges.trame(octets);
  },
  surDepart() {
    table.repartir();
    echanges.vider();
  },
  surEtat: dire,
});

// Reads while the caller shows. connectee: a board is. libre: nothing is being sent to it nor
// installed, which reading would slow. What was read stays from one showing to the next, as long as
// the board does.
function useLien({ connectee, libre }) {
  useEffect(() => {
    if (!connectee || !libre) return undefined;
    lien.demarrer();
    return lien.arreter;
  }, [connectee, libre]);
  useEffect(() => {
    if (connectee) return;
    vider();
    dire(null);
  }, [connectee]);
}

export function useModulesJacdac(carteLibre) {
  const modules = useSyncExternalStore(table.abonner, () => table.modules);
  const muet = useSyncExternalStore(table.abonner, () => table.muet);
  const enMarche = useSyncExternalStore(abonnerActif, () => actif);
  useLien(carteLibre);
  return { modules, actif: enMarche, muet };
}

// { liste, oublies, fond, essai } (echangesReels.mjs).
export function useEchangesJacdac(carteLibre) {
  const etat = useSyncExternalStore(echanges.abonner, () => echanges.etat);
  useLien(carteLibre);
  return etat;
}
