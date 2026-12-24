// How an extension comes to « Appareils voisins »: from the site, from the repository whose
// address the pupil pastes (forges.mjs), or from a file, for its author who writes it. The last
// two are kept in this browser (gardees.mjs), to be there next time, without a network too.
import { TEXTES_SIMULATEUR as TEXTES } from '../../textes/simulateur.fr.mjs';
import { BRANCHEMENTS_DEFAUT, CODE_MAX } from './controle.mjs';
import { ErreurDepot, lireAdresse, telecharger } from './forges.mjs';
import { CATALOGUE } from './catalogue.mjs';

const T = TEXTES.simulateurExtensions;
// An extension kept starts with its last version, or without it after this.
const DELAI_GARDEE_MS = 8000;

const phraseDe = (e) => T.erreurs[e instanceof ErreurDepot ? e.code : 'reseau'];
const dateDe = (le) => new Date(le).toLocaleDateString('fr-FR');
const secondesDe = (ms) => Math.ceil(ms / 1000);

// appareils: creerAppareils(). lireSite(id): the text of an extension of the site. gardees:
// creerGardees(). telechargerDepot: telecharger() of forges.mjs. surChangement(): mes or
// demande changed.
export function creerExtensions({
  appareils,
  lireSite,
  gardees,
  surChangement = () => {},
  catalogue = CATALOGUE,
  telechargerDepot = telecharger,
}) {
  let mes = Object.freeze([]);
  let demande = null;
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

  // A device of an extension kept. note: a sentence in its row.
  function demarrer({ cle: id, nom, code, genre, lieu, adresse }, note = null) {
    const origine = Object.freeze({ genre, lieu, adresse });
    return appareils.ajouter({ id, nom, code, note, origine }, (dit, cle) => {
      // Its name is known once its code runs. Taken out of the menu meanwhile: it stays out.
      const actuelle = gardee(id);
      if (actuelle) garder({ ...actuelle, ...dit });
      appareils.modifier(cle, { nom: dit.nom });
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
  async function demander(fn) {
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
    // Those of the pupil, by name: the extensions kept (gardees.mjs). The same array as long as
    // nothing changed.
    get mes() {
      return mes;
    },
    // What the pupil waits for: null, or { etat: 'telechargement' | 'erreur', texte }.
    get demande() {
      return demande;
    },
    // Reads those of this browser, once.
    preparer() {
      lecture ??= gardees.lister().then((lues) => {
        const nouvelles = lues.filter((e) => !gardee(e.cle));
        if (nouvelles.length > 0) changerMes([...mes, ...nouvelles]);
      });
      return lecture;
    },

    // id: of the catalogue. Rejects when it cannot be loaded.
    async ajouterDuSite(id) {
      const { nom } = catalogue.find((e) => e.id === id);
      await appareils.ajouter({ id, nom, code: await lireSite(id), note: null, origine: null });
    },

    // texte: the address of a repository. Resolves to true once the device is there; else
    // demande says why.
    ajouterParAdresse(texte) {
      return demander(async (options) => {
        const depot = lireAdresse(texte);
        const code = await telechargerDepot(depot, options);
        const { cle, lieu } = depot;
        const avant = gardee(cle);
        const extension = {
          ...{ cle, genre: 'depot', nom: avant?.nom ?? lieu, utile: avant?.utile ?? {} },
          branchements: avant?.branchements ?? BRANCHEMENTS_DEFAUT,
          ...{ lieu, adresse: texte.trim(), code, le: Date.now() },
        };
        garder(extension);
        await demarrer(extension);
      });
    },
    // fichier: { nom, lire() -> text, relisible (lire() gives what it holds now) }.
    ajouterFichier(fichier) {
      return demander(async () => {
        const code = await lireFichier(fichier);
        const { nom } = fichier;
        const cle = `fichier:${nom}`;
        const avant = gardee(cle);
        const extension = {
          ...{ cle, genre: 'fichier', nom: avant?.nom ?? nom, utile: avant?.utile ?? {} },
          branchements: avant?.branchements ?? BRANCHEMENTS_DEFAUT,
          ...{ lieu: nom, adresse: null, code, le: Date.now() },
        };
        garder(extension);
        const appareil = await demarrer(extension);
        if (fichier.relisible) fichiers.set(appareil, fichier);
      });
    },
    // One of mes: the last version of its repository, else the one that is kept, and its row
    // says so. No wait when the forge is busy: there is one to start with.
    ajouterGardee(cle) {
      return demander(async ({ signal }) => {
        const extension = gardee(cle);
        if (extension.genre === 'fichier') {
          await demarrer(extension);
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
        await demarrer(gardee(cle) ?? extension, note);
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
