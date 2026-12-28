// The Jacdac exchanges of the program that runs on the board, from the frames read in its memory:
// { liste, oublies, fond: { liste, oublies } }, as the simulator keeps its own
// (echangesJacdac of simulateur.mjs). Nothing is measured: they have no time, only an order.
import { creerAssembleur } from '../bus/jacdac.mjs';
import { ECHANGES_GARDES } from '../simulateur/journalI2c.mjs';
import { FONDS_GARDES } from '../simulateur/journalJacdac.mjs';
import { ajouterLot } from '../simulateur/journalLots.mjs';

const CADENCE_MS = 100;
const VIDE = Object.freeze({ liste: Object.freeze([]), oublies: 0 });
const RIEN = Object.freeze({ ...VIDE, fond: VIDE, essai: 0 });

// modules(): the classes of the modules, by identifier (creerAssembleur). essai: another number for
// each program, or board.
export function creerEchangesReels({ modules, planifier = (fn) => setTimeout(fn, CADENCE_MS) }) {
  let etat = RIEN;
  let echanges = [];
  let fonds = [];
  let planifie = false;
  const abonnes = new Set();
  const dire = () => abonnes.forEach((fn) => fn());

  function publier() {
    planifie = false;
    if (!echanges.length && !fonds.length) return;
    const lot = (liste) => ({ liste, oublies: 0 });
    etat = {
      ...ajouterLot(etat, lot(echanges), ECHANGES_GARDES),
      fond: ajouterLot(etat.fond, lot(fonds), FONDS_GARDES),
      essai: etat.essai,
    };
    echanges = [];
    fonds = [];
    dire();
  }

  function creer() {
    return creerAssembleur({
      modules,
      origine: 'carte',
      surEchange(echange) {
        (echange.genre === 'fond' ? fonds : echanges).push(echange);
        if (planifie) return;
        planifie = true;
        planifier(publier);
      },
    });
  }
  let assembleur = creer();

  return {
    trame: (octets) => assembleur.trame({ octets: Array.from(octets), juste: true, coupe: false }),
    vider() {
      assembleur = creer();
      echanges = [];
      fonds = [];
      etat = { ...RIEN, essai: etat.essai + 1 };
      dire();
    },
    abonner(fn) {
      abonnes.add(fn);
      return () => abonnes.delete(fn);
    },
    get etat() {
      return etat;
    },
  };
}
