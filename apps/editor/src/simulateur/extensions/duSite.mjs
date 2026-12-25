// The extensions of the site on the simulated board: added by the pupil, or alone, for a program
// that names one of their Jacdac modules. One that the pupil adds stays. One added alone leaves with
// the first program that does not name it any more, and does not come back for a project once the
// pupil has removed it there. Those that come from an address or from a file are never added alone:
// their code comes from elsewhere, the pupil chooses it (extensions.mjs).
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
    un.venue.catch(() => {
      // Not when it is awaited by the pupil since, who is told by the menu.
      if (seuls.get(id) !== un) return;
      seuls.delete(id);
      changerAbsents([...absents, nom]);
    });
  }

  // The starts to wait for, of the devices that these names need.
  const demarrages = (nommees) =>
    appareils.liste
      .filter((a) => a.appareil.enDemarrage && estNomme(decrite(a), nommees))
      .map((a) => a.appareil.demarree)
      .filter((demarree) => !sansFin.has(demarree));

  // Once it runs, or never will: a program that names it need not wait any more.
  const demarre = (un) =>
    un.venue.then(
      () => trouver(un.cle)?.appareil.demarree,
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
    // it does not name leave at once. Gives { pret, attendre, renoncer }: pret, those that it names
    // are there; else attendre, a promise that never rejects: they are, or will never be.
    // renoncer(): the program starts without waiting any more, nor will the next ones for these.
    suivreProgramme({ projet, noms }) {
      changerAbsents([]);
      const voulues = catalogue.filter(
        (e) => estNomme(e, noms.jacdac) && !retires.get(projet)?.has(e.id),
      );
      for (const [id, un] of seuls) {
        if (voulues.includes(un.entree)) continue;
        seuls.delete(id);
        un.voulu = false;
        if (un.cle !== null) appareils.retirer(un.cle);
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
        ...demarrages(noms.jacdac),
      ];
      return {
        pret: attentes.length === 0,
        attendre: Promise.all(attentes).then(() => {}),
        renoncer: () => demarrages(noms.jacdac).forEach((demarree) => sansFin.add(demarree)),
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
