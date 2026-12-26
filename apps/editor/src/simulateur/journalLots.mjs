// What the journals of a program share (journalI2c.mjs, journalSerie.mjs, journalJacdac.mjs):
// their items are gathered in batches for the page, and tell the observed line that made them.

import { SANS_TEMOIN } from './retenus.mjs';

// The end of a line may never come (return, an error): the items that start more than this
// after its entry are not said to be of it, as with the capture of the board, which lasts at
// most as long. When the end does come, all of them are, told by their numbers to the page.
const DUREE_SANS_FIN = 50; // ms
// Between two sendings while the program goes on.
const PERIODE = 100; // ms

// The items of liste with the lines that plages tell: [{ de, a, pendant }], those numbered
// after de and up to a, counted from 1 in the order they ended. avant: how many before liste.
export function marquerPlages(liste, avant, plages) {
  if (!plages) return liste;
  return liste.map((element, i) => {
    const numero = avant + i + 1;
    const plage = plages.find(({ de, a }) => numero > de && numero <= a);
    return plage ? { ...element, pendant: plage.pendant } : element;
  });
}

// What the page keeps after a batch { liste, oublies, plages? } of a journal, from what it
// kept, { liste, oublies }: the last taille items.
export function ajouterLot(gardes, { liste, oublies, plages }, taille) {
  const avant = gardes.oublies;
  const tous = marquerPlages(gardes.liste, avant, plages).concat(
    marquerPlages(liste, avant + gardes.liste.length + oublies, plages),
  );
  const trop = Math.max(0, tous.length - taille);
  return { liste: tous.slice(trop), oublies: avant + oublies + trop };
}

const RIEN = { attend: () => false, presse: () => false, prendre: () => ({}) };

// envoyer({ liste, oublies, plages?, ... }): the items finished since the last sending, the
// last taille of them; oublies: how many before those are lost; plages: see marquerPlages().
// annexe: what else a journal sends: attend(), whether something waits for the next sending;
// presse(), whether to send even with nothing else; prendre(), its fields of the batch.
// horloge() gives milliseconds. periode: between two sendings of what waits.
// temoin: told of what waits as it comes: element(e), plage(p), false when it has no room for it,
// which then leaves at once; envoye(total), all that ended up to total has left.
// unParUn: the items may end in another order than they started, or without having been given by
// nouveau(): those of a line are told one by one, not by all that ended since its entry.
export function creerLots({
  envoyer,
  horloge,
  taille,
  periode = PERIODE,
  annexe = RIEN,
  temoin = SANS_TEMOIN,
  unParUn = false,
}) {
  let finis = [];
  let oublies = 0;
  let debut = 0; // when the first of what waits came
  let marque = null; // the line of the program that runs, when it is known
  let terme = Infinity; // when it is over without saying so
  let total = 0; // items ended since the start
  let entree = 0; // total at the entry of the line
  const tardifs = new WeakMap(); // those that started after terme, with their line
  let tardif = false; // one did, since the entry
  let numeros = []; // unParUn: [{ de, a }], those of the line that did, and have ended
  let plages = [];
  let dernierEnvoi = -Infinity;

  // What waits for the period since debut.
  const enAttente = () => finis.length > 0 || plages.length > 0 || annexe.attend();
  const aEnvoyer = () => enAttente() || annexe.presse();
  // Before something is added that waits.
  function attendre() {
    if (!enAttente()) debut = horloge();
  }

  // The batch of what waits, or null: it is then the caller that sends it.
  function prendre() {
    if (!aEnvoyer()) return null;
    const trop = Math.max(0, finis.length - taille);
    const lot = { liste: finis.slice(trop), oublies: oublies + trop };
    if (plages.length > 0) lot.plages = plages;
    Object.assign(lot, annexe.prendre());
    finis = [];
    oublies = 0;
    plages = [];
    dernierEnvoi = horloge();
    temoin.envoye(total);
    return lot;
  }

  function expedier() {
    const lot = prendre();
    if (lot) envoyer(lot);
  }

  // The last item that ended is of the line. Of those that are forgotten, nothing is kept.
  function numeroter() {
    if (numeros.at(-1)?.a === total - 1) numeros.at(-1).a = total;
    else numeros.push({ de: total - 1, a: total });
    if (numeros[0].a <= total - taille) numeros.shift();
  }

  function relancer() {
    if (aEnvoyer() && horloge() - debut >= periode) expedier();
  }

  return {
    // The fields that a new item starts with: those of the line that runs.
    nouveau(bus) {
      const aTemps = horloge() <= terme;
      const element = {
        bus,
        origine: 'simule',
        coupe: false,
        ...(marque && aTemps && { pendant: marque }),
        parties: [],
      };
      if (marque && !aTemps) {
        tardifs.set(element, marque);
        tardif = true;
      }
      return element;
    },
    // The line that runs adds to an item started before it: the item is of that line.
    completer(element) {
      if (!marque) return;
      if (horloge() <= terme) element.pendant = marque;
      else {
        tardifs.set(element, marque);
        tardif = true;
      }
    },
    finir(element) {
      attendre();
      finis.push(element);
      total++;
      if (unParUn && marque && tardifs.get(element) === marque) numeroter();
      // Not at each one: a program may make thousands of them before the next sending.
      if (finis.length === 2 * taille) oublies += finis.splice(0, taille).length;
      relancer();
      if (finis.length > 0 && !temoin.element(element)) expedier();
    },
    // How many items have ended since the start: the number of the last one (marquerPlages()).
    total: () => total,
    // The line that runs, or null.
    marque: () => marque,
    // The entry of the observed line: { ligne, passage } of the items that start from now on,
    // for a limited time. null: what ran is over.
    pendant(ou) {
      marque = ou;
      terme = horloge() + DUREE_SANS_FIN;
      entree = total;
      tardif = false;
      numeros = [];
    },
    // The end of the line: all since its entry is of it. ouverts: the items not finished yet.
    // Gives whether the page has to be told, with a new plage.
    sortir(ouverts) {
      const aDire = Boolean(marque && tardif);
      if (aDire) {
        attendre();
        const siennes = unParUn ? numeros : [{ de: entree, a: total }];
        const nouvelles = siennes.map((plage) => ({ ...plage, pendant: marque }));
        plages.push(...nouvelles);
        for (const element of ouverts) {
          if (unParUn ? tardifs.get(element) === marque : tardifs.has(element)) {
            element.pendant = marque;
          }
        }
        for (const plage of nouvelles) if (!temoin.plage(plage)) expedier();
      }
      marque = null;
      tardif = false;
      return aDire;
    },
    // For a journal that does not send by the time alone: what waits leaves now, unless
    // something left less than a period ago.
    signaler() {
      if (horloge() - dernierEnvoi >= PERIODE) expedier();
    },
    attendre,
    // What came does not wait for the period when nothing was sent for one.
    presser() {
      if (horloge() - dernierEnvoi >= periode) expedier();
      else relancer();
    },
    relancer,
    prendre,
    // All that is finished leaves now, whatever the period.
    expedier,
    // The program is about to wait: sends what is due. Gives in how many ms the rest will be,
    // Infinity without any: the wait must not go past it, for relancer() to send it then.
    avantAttente() {
      relancer();
      return aEnvoyer() ? debut + periode - horloge() : Infinity;
    },
  };
}
