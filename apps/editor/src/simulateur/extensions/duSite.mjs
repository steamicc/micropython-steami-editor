// The extensions of the site on the simulated board: added by the pupil, or alone, for a program
// that names one of their Jacdac modules. One that the pupil adds stays. One added alone leaves with
// the first program that does not name it any more, and does not come back for a project once the
// pupil has removed it there.
//
// The modules of one added alone start afresh with each program (« Essayer » or Ctrl-D, not a line of
// the console): what the former program wrote is gone, and what the pupil set stays. When it leaves,
// its cursors, its numbers and its choices are kept as long as the page is open, for the next one,
// whatever the project. Nothing moves for one that the pupil added.
//
// Those that come from an address or from a file are never added alone: their code comes from
// elsewhere, the pupil chooses it (extensions.mjs).
import { classesNommees, estNomme, placeDe } from './catalogue.mjs';

// appareils: creerAppareils(). lireSite(id): the text of an extension of the site. catalogue: see
// catalogue.mjs. surChangement(): absents changed.
export function creerExtensionsDuSite({ appareils, lireSite, catalogue, surChangement }) {
  // One that comes, or one added alone that is there: { entree, cle (null until it is in the list),
  // voulu (false: it is not to come any more), venue (a promise: it is in the list) }.
  const enRoute = new Set();
  const seuls = new Map(); // id -> the last one added alone, removed since perhaps
  const retires = new Map(); // project -> Set of the ids that the pupil has removed there
  // The starts (appareil.demarree) that a program has awaited in vain: some never end, their module
  // plugged all the same. Another one when the device is started again.
  const sansFin = new WeakSet();
  const ranges = new Map(); // id -> reglages() of the one that left, until they are given back
  // appareil -> the last answer awaited, a promise, until it comes: its modules have started afresh,
  // or its settings were given back.
  const reponses = new Map();
  // Those whose answer was awaited in vain: not any more, until the last one comes. That of a device
  // started again comes at once.
  const muets = new WeakSet();
  let absents = Object.freeze([]);

  const entreeDe = (id) => catalogue.find((e) => e.id === id);
  // The catalogue says what one of the site brings, before its code and whatever it says. The name of
  // one of the pupil counts as a class: utile is optional, two servos would be one too many.
  const decrite = (appareil) =>
    entreeDe(appareil.id) ?? {
      ...appareil,
      utile: { classes: [...(appareil.utile?.classes ?? []), appareil.nom] },
    };
  const trouver = (cle) => appareils.liste.find((a) => a.cle === cle);

  function changerAbsents(suite) {
    if (suite.length === absents.length) return;
    absents = Object.freeze(suite);
    surChangement();
  }

  // reponse: null when there is nothing to wait for.
  function noterReponse(appareil, reponse) {
    if (!reponse) return;
    reponses.set(appareil, reponse);
    reponse.then(() => {
      if (reponses.get(appareil) !== reponse) return;
      reponses.delete(appareil);
      muets.delete(appareil);
    });
  }

  function partir(un) {
    const { appareil } = trouver(un.cle) ?? {};
    if (!appareil) return;
    // Else it leaves before it has got those of the one before.
    if (!ranges.has(un.entree.id)) ranges.set(un.entree.id, appareil.reglages?.() ?? []);
    appareils.retirer(un.cle);
  }

  // Once it is in the list.
  async function rendreReglages(un) {
    const { appareil } = trouver(un.cle) ?? {};
    // Started again meanwhile, it has another promise.
    while (appareil?.enDemarrage) await appareil.demarree;
    const { id } = un.entree;
    if (!ranges.has(id) || !trouver(un.cle)) return;
    const reglages = ranges.get(id);
    ranges.delete(id);
    noterReponse(appareil, appareil.rendre?.(reglages));
  }

  async function amener(un) {
    const { id, nom } = un.entree;
    try {
      const code = await lireSite(id);
      un.cle = await appareils.ajouter({
        ...{ id, nom, code, note: null, origine: null, place: placeDe(un.entree) },
      });
      if (!un.voulu) appareils.retirer(un.cle);
    } finally {
      enRoute.delete(un);
    }
  }
  function venir(entree) {
    const un = { entree, cle: null, voulu: true, venue: null };
    enRoute.add(un);
    un.venue = amener(un);
    return un;
  }

  function venirSeul(entree) {
    const { id, nom } = entree;
    const un = venir(entree);
    seuls.set(id, un);
    // First of all: who waits for its start also waits for the answer.
    un.venue.then(
      () => rendreReglages(un),
      () => {
        // Not when it is awaited by the pupil since, who is told by the menu.
        if (seuls.get(id) !== un) return;
        seuls.delete(id);
        changerAbsents([...absents, nom]);
      },
    );
  }

  // What a program waits for, of a device: its start, then its answer. One whose start never ends
  // answers all the same. A promise, null when there is nothing to wait for any more.
  function attente(appareil) {
    if (appareil.enDemarrage && !sansFin.has(appareil.demarree)) return appareil.demarree;
    return muets.has(appareil) ? null : (reponses.get(appareil) ?? null);
  }
  // The devices to wait for, among those that these names need.
  const attendus = (nommees) =>
    appareils.liste
      .filter((a) => estNomme(decrite(a), nommees))
      .map((a) => a.appareil)
      .filter(attente);
  // Again after each one: the pupil may start it again meanwhile.
  async function repondu(appareil) {
    while (appareil && attente(appareil)) await attente(appareil);
  }
  const demarre = (un) =>
    un.venue.then(
      () => repondu(trouver(un.cle)?.appareil),
      () => {},
    );

  return {
    // The names of those that the last program needed and that could not be loaded. The same array
    // as long as nothing changed.
    get absents() {
      return absents;
    },
    // By the pupil. Rejects when it cannot be loaded.
    ajouter(id) {
      const entree = entreeDe(id);
      changerAbsents(absents.filter((nom) => nom !== entree.nom));
      const seul = seuls.get(id);
      if (!seul || !enRoute.has(seul)) return venir(entree).venue;
      // It was coming alone, not shown yet: that one.
      seuls.delete(id);
      return seul.venue;
    },
    // A program of this project starts: noms, what it names (capteursUtilises.mjs). The modules that
    // it does not name leave at once, those of the others that came alone start afresh. Gives { pret,
    // attendre, renoncer }: pret, those that it names are there and have answered since; else
    // attendre, a promise that never rejects: they have, or never will. renoncer(): the program
    // starts without waiting any more, nor will the next ones for these.
    suivreProgramme({ projet, noms }) {
      changerAbsents([]);
      const voulues = catalogue.filter(
        (e) => estNomme(e, noms.jacdac) && !retires.get(projet)?.has(e.id),
      );
      for (const [id, un] of seuls) {
        if (voulues.includes(un.entree)) continue;
        seuls.delete(id);
        un.voulu = false;
        partir(un);
      }
      for (const un of seuls.values()) {
        const { appareil } = trouver(un.cle) ?? {};
        noterReponse(appareil, appareil?.repartir?.());
      }
      // Any device that has such a module does, that of the pupil too.
      const presents = () => [
        ...appareils.liste.map(decrite),
        ...[...enRoute].filter((un) => un.voulu).map((un) => un.entree),
      ];
      for (const entree of voulues) {
        const servies = new Set(presents().flatMap((e) => classesNommees(e, noms.jacdac)));
        if (!classesNommees(entree, noms.jacdac).every((c) => servies.has(c))) venirSeul(entree);
      }
      const attentes = [
        ...[...enRoute].filter((un) => un.voulu && estNomme(un.entree, noms.jacdac)).map(demarre),
        ...attendus(noms.jacdac).map(repondu),
      ];
      return {
        pret: attentes.length === 0,
        attendre: Promise.all(attentes).then(() => {}),
        renoncer() {
          for (const appareil of attendus(noms.jacdac)) {
            if (appareil.enDemarrage) sansFin.add(appareil.demarree);
            if (reponses.has(appareil)) muets.add(appareil);
          }
        },
      };
    },
    // cle: of a device, of the site or not, removed by the pupil, for this project.
    retirer(cle, projet) {
      const { id } = trouver(cle) ?? {};
      appareils.retirer(cle);
      // One of two of the same kind: the pupil still wants the other one.
      if (!entreeDe(id) || appareils.liste.some((a) => a.id === id)) return;
      if (!retires.has(projet)) retires.set(projet, new Set());
      retires.get(projet).add(id);
    },
  };
}
