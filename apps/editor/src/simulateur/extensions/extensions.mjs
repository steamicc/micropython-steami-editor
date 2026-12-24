// How an extension comes to the simulated board: from the site, from the repository whose
// address the pupil pastes (forges.mjs), or from a file, for its author who writes it. The last
// two are kept in this browser (gardees.mjs), to be there next time, without a network too.
import { TEXTES_SIMULATEUR as TEXTES } from '../../textes/simulateur.fr.mjs';
import { CATALOGUE, classesJacdac, placeDe } from './catalogue.mjs';
import { BRANCHEMENTS_DEFAUT, CODE_MAX } from './controle.mjs';
import { creerExtensionsDuSite } from './duSite.mjs';
import { ErreurDepot, lireAdresse, telecharger } from './forges.mjs';

const T = TEXTES.simulateurExtensions;
// An extension kept starts with its last version, or without it after this.
const DELAI_GARDEE_MS = 8000;

// Those of an extension whose code has said nothing yet: the menu where it was asked for.
const branchementsDe = (place) => (place === 'jacdac' ? ['jacdac'] : BRANCHEMENTS_DEFAUT);

const phraseDe = (e) => T.erreurs[e instanceof ErreurDepot ? e.code : 'reseau'];
const dateDe = (le) => new Date(le).toLocaleDateString('fr-FR');
const secondesDe = (ms) => Math.ceil(ms / 1000);

// appareils: creerAppareils(). lireSite(id): the text of an extension of the site. gardees:
// creerGardees(). telechargerDepot: telecharger() of forges.mjs. surChangement(): mes, demande or
// absents changed.
export function creerExtensions({
  appareils,
  lireSite,
  gardees,
  surChangement = () => {},
  catalogue = CATALOGUE,
  telechargerDepot = telecharger,
}) {
  const duSite = creerExtensionsDuSite({ appareils, lireSite, catalogue, surChangement });
  let mes = Object.freeze([]);
  let demande = null;
  let depuis = null; // the place whose menu made demande
  let abandon = null; // of the request of the form
  let lecture = null;
  const fichiers = new Map(); // cle of a device -> its file, which may be read again

  function changerMes(suite) {
    mes = Object.freeze(suite.sort((a, b) => a.nom.localeCompare(b.nom, 'fr')));
    surChangement();
  }
  function dire(suite) {
    demande = suite && Object.freeze(suite);
    surChangement();
  }

  const gardee = (cle) => mes.find((e) => e.cle === cle);
  function garder(extension) {
    changerMes([...mes.filter((e) => e.cle !== extension.cle), extension]);
    return gardees.garder(extension);
  }

  // A device of an extension kept. place: of the menu where it was asked for, it shows there until
  // its code runs. note: a sentence in its row.
  function demarrer(extension, place, note = null) {
    const { cle: id, nom, code, genre, lieu, adresse, utile, branchements } = extension;
    const origine = Object.freeze({ genre, lieu, adresse });
    const donne = { id, nom, code, note, origine, place, utile, branchements };
    return appareils.ajouter(donne, (dit, cle) => {
      // Its name is known once its code runs. Taken out of the menu meanwhile: it stays out.
      const actuelle = gardee(id);
      if (actuelle) garder({ ...actuelle, ...dit });
      appareils.modifier(cle, { nom: dit.nom });
      // The pupil does not see it where they are.
      const avant = place;
      place = placeDe(dit);
      if (place === avant || (demande && demande.etat !== 'ailleurs')) return;
      depuis = avant;
      dire({ etat: 'ailleurs', cle, nom: dit.nom, place });
    });
  }

  async function lireFichier(fichier) {
    const texte = await fichier.lire().catch(() => {
      throw new ErreurDepot('fichier');
    });
    if (new Blob([texte]).size > CODE_MAX) throw new ErreurDepot('taille');
    return texte;
  }

  // One request of the form or of the menu at a time: a new one gives up the one before.
  async function demander(place, fn) {
    depuis = place;
    abandon?.abort();
    const controleur = new AbortController();
    abandon = controleur;
    const { signal } = controleur;
    dire({ etat: 'telechargement', texte: T.telechargement });
    try {
      await fn({
        signal,
        surAttente(ms) {
          if (signal.aborted) return;
          dire({
            etat: 'telechargement',
            texte: ms > 0 ? T.attente(secondesDe(ms)) : T.telechargement,
          });
        },
      });
      if (signal.aborted) return false;
      dire(null);
      return true;
    } catch (e) {
      if (!signal.aborted) dire({ etat: 'erreur', texte: phraseDe(e) });
      return false;
    } finally {
      if (abandon === controleur) abandon = null;
    }
  }

  return {
    // The entries of the site (catalogue.mjs).
    catalogue,
    // The classes of jacdac that they have a module for.
    classesJacdac: Object.freeze(catalogue.flatMap(classesJacdac)),
    // Those of the pupil, by name: the extensions kept (gardees.mjs). The same array as long as
    // nothing changed.
    get mes() {
      return mes;
    },
    // What the pupil waits for: null, or { etat: 'telechargement' | 'erreur', texte }; or where the
    // device cle has gone, { etat: 'ailleurs', cle, nom, place }.
    get demande() {
      return demande;
    },
    // Where the pupil is told: the place (placeDe()) whose menu asked for it.
    get depuis() {
      return depuis;
    },
    // Reads those of this browser, once.
    preparer() {
      lecture ??= gardees.lister().then((lues) => {
        const nouvelles = lues.filter((e) => !gardee(e.cle));
        if (nouvelles.length > 0) changerMes([...mes, ...nouvelles]);
      });
      return lecture;
    },

    // See duSite.mjs. ajouterDuSite(id): of the catalogue; absents: names.
    ajouterDuSite: duSite.ajouter,
    suivreProgramme: duSite.suivreProgramme,
    retirer: duSite.retirer,
    get absents() {
      return duSite.absents;
    },

    // texte: the address of a repository. Resolves to true once the device is there; else
    // demande says why. place: of the menu.
    ajouterParAdresse(texte, place = 'voisins') {
      return demander(place, async (options) => {
        const depot = lireAdresse(texte);
        const code = await telechargerDepot(depot, options);
        const { cle, lieu } = depot;
        const avant = gardee(cle);
        const extension = {
          ...{ cle, genre: 'depot', nom: avant?.nom ?? lieu, utile: avant?.utile ?? {} },
          branchements: avant?.branchements ?? branchementsDe(place),
          ...{ lieu, adresse: texte.trim(), code, le: Date.now() },
        };
        garder(extension);
        await demarrer(extension, place);
      });
    },
    // fichier: { nom, lire() -> text, relisible (lire() gives what it holds now) }.
    ajouterFichier(fichier, place = 'voisins') {
      return demander(place, async () => {
        const code = await lireFichier(fichier);
        const { nom } = fichier;
        const cle = `fichier:${nom}`;
        const avant = gardee(cle);
        const extension = {
          ...{ cle, genre: 'fichier', nom: avant?.nom ?? nom, utile: avant?.utile ?? {} },
          branchements: avant?.branchements ?? branchementsDe(place),
          ...{ lieu: nom, adresse: null, code, le: Date.now() },
        };
        garder(extension);
        const appareil = await demarrer(extension, place);
        if (fichier.relisible) fichiers.set(appareil, fichier);
      });
    },
    // One of mes: the last version of its repository, else the one that is kept, and its row
    // says so. No wait when the forge is busy: there is one to start with.
    ajouterGardee(cle) {
      const extension = gardee(cle);
      const place = placeDe(extension);
      return demander(place, async ({ signal }) => {
        if (extension.genre === 'fichier') {
          await demarrer(extension, place);
          return;
        }
        let note = null;
        try {
          const code = await telechargerDepot(lireAdresse(extension.adresse), {
            ...{ signal, essais: 1, delai: DELAI_GARDEE_MS },
          });
          garder({ ...gardee(cle), code, le: Date.now() });
        } catch (e) {
          signal.throwIfAborted();
          note = { alerte: true, texte: T.gardee(phraseDe(e), dateDe(extension.le)) };
        }
        await demarrer(gardee(cle) ?? extension, place, note);
      });
    },
    // The pupil gives up, or has read the error.
    annuler() {
      abandon?.abort();
      abandon = null;
      dire(null);
    },
    oublier(cle) {
      changerMes(mes.filter((e) => e.cle !== cle));
      return gardees.oublier(cle);
    },

    // Whether the file of this device can be read again without asking for it.
    relisible: (cle) => fichiers.has(cle),
    // The code of a device, read again where it comes from: fichier, or the file it had, or its
    // repository. The device keeps its place on the air.
    async recharger(cle, fichier = fichiers.get(cle)) {
      const trouver = () => appareils.liste.find((a) => a.cle === cle);
      const { id, origine, appareil } = trouver();
      const parDepot = origine.genre === 'depot';
      const noter = (texte, alerte = false) =>
        appareils.modifier(cle, { note: texte && { texte, alerte } });
      if (parDepot) noter(T.telechargement);
      try {
        const code = parDepot
          ? await telechargerDepot(lireAdresse(origine.adresse), {
              surAttente: (ms) => noter(ms > 0 ? T.attente(secondesDe(ms)) : T.telechargement),
            })
          : await lireFichier(fichier);
        if (!trouver()) return;
        const avant = gardee(id);
        if (avant) garder({ ...avant, code, le: Date.now() });
        if (fichier?.relisible) fichiers.set(cle, fichier);
        const change = code !== appareil.code;
        if (change || !parDepot || appareil.etat === 'arret') appareil.relancer(code);
        noter(parDepot ? (change ? T.misAJour : T.aJour) : null);
      } catch (e) {
        if (trouver()) noter(phraseDe(e), true);
      }
    },
  };
}
