// The extensions of the site on the simulated board: added by the pupil, or alone, for a program
// that names one of their Jacdac modules: two of them when it makes two objects, for one that says
// so (utile.parObjet). Those that go with these modules (utile.avec) come too. One that the pupil
// adds stays. One added alone leaves with the first program that does not need it any more, the last
// one first, and does not come back for a project once the pupil has removed it there.
//
// The modules of one added alone start afresh with each program (« Essayer » or Ctrl-D, not a line of
// the console): what the former program wrote is gone, and what the pupil set stays. When it leaves,
// its cursors, its numbers and its choices are kept as long as the page is open, for the next one,
// whatever the project: with two of them, those of the first one for the first one. Nothing moves
// for one that the pupil added.
//
// Those that come from an address or from a file are never added alone: their code comes from
// elsewhere, the pupil chooses it (extensions.mjs).
import { avecCompagnons, classesNommees, estNomme, placeDe } from './catalogue.mjs';

// appareils: creerAppareils(). lireSite(id): the text of an extension of the site. catalogue: see
// catalogue.mjs. surChangement(): absents changed.
export function creerExtensionsDuSite({ appareils, lireSite, catalogue, surChangement }) {
  // One that comes, or one added alone that is there: { entree, cle (null until it is in the list),
  // voulu (false: it is not to come any more), venue (a promise: it is in the list), regle (it has
  // had the settings that it was to get), rang (its place in ranges when it came) }.
  const enRoute = new Set();
  const seuls = new Set(); // those added alone, in their order in the list
  // project -> Map: id -> { restent, dontSeuls, sur }: the pupil has removed one there, restent stayed,
  // dontSeuls of them added alone, when the last program needed sur of them.
  const retires = new Map();
  let besoins = new Map(); // id -> how many of them the last program needs, whatever was removed
  // The starts (appareil.demarree) that a program has awaited in vain: some never end, their module
  // plugged all the same. Another one when the device is started again.
  const sansFin = new WeakSet();
  // « id place » -> reglages() of the one that left, until they are given back. place: from 0, among
  // those of this id added alone.
  const ranges = new Map();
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

  const seulsDe = (id) => [...seuls].filter((un) => un.entree.id === id);
  const rangDe = (un) => seulsDe(un.entree.id).indexOf(un);

  function partir(un) {
    const ou = `${un.entree.id} ${un.regle ? rangDe(un) : un.rang}`;
    seuls.delete(un);
    un.voulu = false;
    const { appareil } = trouver(un.cle) ?? {};
    if (!appareil) return;
    // Else it leaves before it has got those of the one before.
    if (un.regle || !ranges.has(ou)) ranges.set(ou, appareil.reglages?.() ?? []);
    appareils.retirer(un.cle);
  }

  // Once it is in the list.
  async function rendreReglages(un) {
    const { appareil } = trouver(un.cle) ?? {};
    // Started again meanwhile, it has another promise.
    while (appareil?.enDemarrage) await appareil.demarree;
    if (!trouver(un.cle)) return;
    un.regle = true;
    const ou = `${un.entree.id} ${un.rang}`;
    if (!ranges.has(ou)) return;
    const reglages = ranges.get(ou);
    ranges.delete(ou);
    noterReponse(appareil, appareil.rendre?.(reglages));
  }

  // avant: another one that comes, to be in the list before.
  async function amener(un, avant) {
    const { id, nom } = un.entree;
    try {
      const code = await lireSite(id);
      await avant?.venue.catch(() => {});
      un.cle = await appareils.ajouter({
        ...{ id, nom, code, note: null, origine: null, place: placeDe(un.entree) },
      });
      if (!un.voulu) appareils.retirer(un.cle);
    } finally {
      enRoute.delete(un);
    }
  }
  function venir(entree, avant = null) {
    const un = { entree, cle: null, voulu: true, venue: null, regle: false, rang: 0 };
    enRoute.add(un);
    un.venue = amener(un, avant);
    return un;
  }

  function venirSeul(entree) {
    const { id, nom } = entree;
    const un = venir(entree, seulsDe(id).at(-1));
    seuls.add(un);
    un.rang = rangDe(un);
    // First of all: who waits for its start also waits for the answer.
    un.venue.then(
      () => rendreReglages(un),
      () => {
        // Not when it is awaited by the pupil since, who is told by the menu.
        if (!seuls.delete(un)) return;
        if (!absents.includes(nom)) changerAbsents([...absents, nom]);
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

  // How many of this id are there, or come.
  const nombreDe = (id) =>
    appareils.liste.filter((a) => a.id === id).length +
    [...enRoute].filter((un) => un.voulu && un.entree.id === id).length;

  // How many modules of this entry a program needs for this class, that it names.
  const besoinDe = ({ utile }, classe, nombres) =>
    utile.parObjet ? Math.min(2, nombres[classe] ?? 1) : 1;
  // Without those that the pupil has removed in this project; one for a new object comes.
  function voulus(projet, { id }, besoin) {
    const { restent, sur } = retires.get(projet)?.get(id) ?? { restent: 0, sur: 0 };
    return Math.min(besoin, restent) + Math.max(0, besoin - sur);
  }
  // How many of those added alone stay: one added by hand since does not make them leave.
  function seulsVoulus(projet, { id }, besoin) {
    const { dontSeuls, sur } = retires.get(projet)?.get(id) ?? { dontSeuls: 0, sur: 0 };
    const parLaMain = nombreDe(id) - seulsDe(id).length;
    return Math.max(
      Math.min(besoin, dontSeuls) + Math.max(0, besoin - sur),
      voulus(projet, { id }, besoin) - parLaMain,
    );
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
      const seul = seulsDe(id).find((un) => enRoute.has(un));
      if (!seul) return venir(entree).venue;
      // It was coming alone, not shown yet: that one.
      seuls.delete(seul);
      return seul.venue;
    },
    // A program of this project starts: noms, what it names, nombres, compterObjets() of it
    // (capteursUtilises.mjs), none without it. The modules that it does not need leave at once, those
    // of the others that came alone start afresh. Gives { pret, attendre, renoncer }: pret, those that
    // it names are there and have answered since; else attendre, a promise that never rejects: they
    // have, or never will. renoncer(): the program starts without waiting any more, nor will the next
    // ones for these.
    suivreProgramme({ projet, noms, nombres = {} }) {
      changerAbsents([]);
      const nommees = avecCompagnons(catalogue, noms.jacdac);
      // Those that it needs, by class: [[class, how many]].
      const parClasse = (entree) =>
        classesNommees(entree, nommees).map((c) => [c, besoinDe(entree, c, nombres)]);
      besoins = new Map();
      for (const entree of catalogue) {
        const besoin = Math.max(0, ...parClasse(entree).map(([, n]) => n));
        besoins.set(entree.id, besoin);
        // The last one first: the places of the others do not move.
        seulsDe(entree.id)
          .slice(seulsVoulus(projet, entree, besoin))
          .toReversed()
          .forEach(partir);
      }
      for (const un of seuls) {
        const { appareil } = trouver(un.cle) ?? {};
        noterReponse(appareil, appareil?.repartir?.());
      }
      // Any device that has such a module does, that of the pupil too.
      const presents = () => [
        ...appareils.liste.map(decrite),
        ...[...enRoute].filter((un) => un.voulu).map((un) => un.entree),
      ];
      for (const entree of catalogue) {
        const ici = presents();
        const manquent = parClasse(entree).map(
          ([classe, n]) =>
            voulus(projet, entree, n) - ici.filter((e) => estNomme(e, [classe])).length,
        );
        for (let n = Math.max(0, ...manquent); n > 0; n--) venirSeul(entree);
      }
      const attentes = [
        ...[...enRoute].filter((un) => un.voulu && estNomme(un.entree, nommees)).map(demarre),
        ...attendus(nommees).map(repondu),
      ];
      return {
        pret: attentes.length === 0,
        attendre: Promise.all(attentes).then(() => {}),
        renoncer() {
          for (const appareil of attendus(nommees)) {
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
      for (const un of seuls) if (un.cle === cle) seuls.delete(un);
      if (!entreeDe(id)) return;
      if (!retires.has(projet)) retires.set(projet, new Map());
      const sur = Math.max(1, besoins.get(id) ?? 0);
      const restent = Math.min(sur, nombreDe(id));
      retires.get(projet).set(id, { restent, dontSeuls: seulsDe(id).length, sur });
    },
  };
}
