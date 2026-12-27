// The Jacdac exchanges of the program, gathered in batches for the page, from the frames of the
// simulated line (puces/ligneJacdac.mjs). Each has the shape that src/bus/phrases.mjs reads, without
// any time: nothing is measured here. The background frames go apart: a module sends some all the
// time, and they must not push the exchanges out.
import { creerAssembleur } from '../bus/jacdac.mjs';
import { ECHANGES_GARDES } from './journalI2c.mjs';
import { creerLots } from './journalLots.mjs';
import { SANS_TEMOIN } from './retenus.mjs';

// How many background frames are kept, by a sending as by the page (simulateur.mjs).
export const FONDS_GARDES = 50;

// A module of the line answers in a few ms: a question is given without its reply after this time.
// The library asks again after 30 ms, which gives it earlier.
const SANS_REPONSE_MS = 100;

const CMD = 1; // the flag of a request

// envoyer({ liste, oublies, plages?, fond? }): as creerLots(); fond: { liste, oublies } of the
// background frames since the last sending. modules(): the table of creerAssembleur(), read when a
// frame needs it. temoin: creerTemoin() of retenus.mjs, which has the exchanges that wait for the
// next sending, not the background.
export function creerJournalJacdac({
  envoyer,
  horloge,
  modules,
  taille = ECHANGES_GARDES,
  periode,
  temoin = SANS_TEMOIN,
}) {
  let fonds = [];
  let fondsOublies = 0;
  const lots = creerLots({
    ...{ envoyer, horloge, taille, periode, temoin },
    annexe: {
      attend: () => fonds.length > 0,
      presse: () => false,
      prendre() {
        if (fonds.length === 0) return {};
        const fond = { liste: fonds, oublies: fondsOublies };
        fonds = [];
        fondsOublies = 0;
        return { fond };
      },
    },
  });

  // What the board asked and that is not given yet, as nouveau() starts it: with the line that ran
  // when its frame left. Those whose frame is on the line, by its rank for the assembler.
  const enCours = new Set();
  const parRang = new Map();
  let rang = -1;
  let derniere = 0; // when the last of them was on the line

  function garderFond(echange) {
    lots.attendre();
    fonds.push(echange);
    if (fonds.length > FONDS_GARDES) {
      fonds.shift();
      fondsOublies++;
    }
    lots.relancer();
  }

  function oublier(sien) {
    enCours.delete(parRang.get(sien));
    parRang.delete(sien);
  }

  const assembleur = creerAssembleur({
    modules,
    origine: 'simule',
    surEchange(echange, sien) {
      const debut = parRang.get(sien);
      oublier(sien);
      if (echange.genre === 'fond') garderFond(echange);
      // An event is of no line: a module sends it when it wants.
      else lots.finir(debut ? Object.assign(debut, echange) : echange);
    },
  });

  function relancer() {
    if (parRang.size > 0 && horloge() - derniere >= SANS_REPONSE_MS) assembleur.finir();
    lots.relancer();
  }

  return {
    // Of the line: surDepart() and surTrame().
    depart() {
      const debut = lots.nouveau('JACDAC');
      enCours.add(debut);
      return debut;
    },
    trame(octets, { depart }) {
      rang++;
      if (depart) {
        parRang.set(rang, depart);
        derniere = horloge();
      }
      assembleur.trame({ octets: Array.from(octets), juste: true, coupe: false });
      // The announce of the board, or anything else that asks nothing.
      if (!(octets[3] & CMD)) oublier(rang);
    },
    pendant: lots.pendant,
    // The end of the observed line: what it asked is of it, answered or not.
    sortir() {
      lots.sortir(enCours);
    },
    relancer,
    expedier: lots.expedier,
    // As that of creerLots(), also for a question that waits for its reply.
    avantAttente() {
      relancer();
      const reponse = parRang.size > 0 ? derniere + SANS_REPONSE_MS - horloge() : Infinity;
      return Math.min(lots.avantAttente(), reponse);
    },
    // What ran is over, or stops: all leaves, a question without its reply as it is. The line has
    // told all its frames before (terminer() of puces/ligneJacdac.mjs): no reply is on its way.
    vider() {
      assembleur.finir();
      lots.expedier();
    },
  };
}
