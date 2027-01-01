// "Envoyer sur la carte": the project goes into /flash, then the board
// restarts on it. Files of the board that are not in the project are never
// touched.
import { ErreurLecteur } from '@steamicc/board-connection/carte-logique';
import { FICHIER_PRINCIPAL } from '../projet/projet.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { lireEnvoi, retenirEnvoi } from './envoisConnus.mjs';
import { listeAncienne } from './passages.mjs';
import { ID_EDITEUR } from './essai.mjs';
import { empreinte } from './firmware.mjs';
import { redemarrerEtSuivre } from './suivi.mjs';
import { lireRadioUneFois } from './radio.mjs';
import { lisLeClavier } from './situation.mjs';
import { listerFlash, seuleCopieDe } from './sauvegarde.mjs';
import { lancerTache, relireListe, texteErreur } from './tache.mjs';

const octetsDe = (texte) => new TextEncoder().encode(texte);

// main.py last: it never runs with a file missing or too old.
const enOrdre = (projet) => [
  ...projet.fichiers.filter((f) => f.nom !== FICHIER_PRINCIPAL),
  ...projet.fichiers.filter((f) => f.nom === FICHIER_PRINCIPAL),
];

// Writes the files, the board being at rest (lancerTache), then restarts it:
// 'envoye', or 'echec' at the first file refused (surErreur) or when
// continuer() says no; nothing more is written then.
// avantRedemarrage: the files are all there. redemarrer: true if it did.
export async function envoyerProjet(
  projet,
  repl,
  {
    surEtape = () => {},
    surEcrit = () => {},
    surErreur = () => {},
    continuer = () => true,
    avantRedemarrage = () => {},
    redemarrer = () => repl.redemarrerLogiciel(),
  } = {},
) {
  for (const { nom, contenu } of enOrdre(projet)) {
    if (!continuer()) return 'echec';
    surEtape(nom);
    try {
      await repl.ecrireFichier(`/flash/${nom}`, contenu);
    } catch (err) {
      surErreur(err);
      return 'echec';
    }
    await surEcrit(nom, contenu);
  }
  await avantRedemarrage();
  if (!continuer()) return 'echec';
  return (await redemarrer()) ? 'envoye' : 'echec';
}

const estVide = (texte) => texte.trim() === '';

// The main.py that MicroPython writes itself in a new /flash (factoryreset.c): its
// install has just erased the board, and there is nothing of the student in it.
const PRINCIPAL_DE_MICROPYTHON = '# main.py -- put your code here!';
const sansProgramme = (texte) => estVide(texte) || texte.trim() === PRINCIPAL_DE_MICROPYTHON;

// What sending the project would do to the files of the board:
// - remplaces: [{ nom, octets }], the ones replaced by something else, with the
//   names of the board; never a main.py without a program;
// - principalConserve: the main.py of the project is empty (a file of the board
//   opened alone has such a one), the one of the board is not and must stay;
// - identiques: { nom: sha256 }, the files of the project that the board already
//   has, under the same name and with the same bytes: nothing to write. A file
//   the board could not be read is never one (the error stops the send).
// connu(name): sha256 of what this project last sent there.
export async function fichiersRemplaces(projet, repl, liste, { connu, continuer = () => true }) {
  const remplaces = [];
  const identiques = {};
  let principalConserve = false;
  for (const { nom, contenu } of enOrdre(projet)) {
    // /flash is FAT: Capteurs.py and capteurs.py are the same file.
    const present = liste.find((f) => f.nom.toLowerCase() === nom.toLowerCase());
    // Its backup could not take its name back, and cannot be read: writing the
    // file would delete it, so nothing is sent.
    const copie = liste
      .map((f) => seuleCopieDe(f.nom, liste))
      .find((x) => x?.toLowerCase() === nom.toLowerCase());
    if (copie && !present?.dossier) throw new ErreurLecteur(TEXTES.envoiSauvegarde(copie));
    if (!present) continue;
    if (present.dossier) throw new ErreurLecteur(TEXTES.envoiDossier(present.nom));
    if (!continuer()) break;
    const octets = await repl.lireFichier(`/flash/${present.nom}`);
    const aRemplacer =
      nom !== FICHIER_PRINCIPAL || !sansProgramme(new TextDecoder().decode(octets));
    if (nom === FICHIER_PRINCIPAL && estVide(contenu) && aRemplacer) {
      principalConserve = true;
      continue;
    }
    const surCarte = await empreinte(octets);
    const duProjet = await empreinte(octetsDe(contenu));
    // Under another case, it is written as before: the name changes on the board.
    if (surCarte === duProjet && present.nom === nom) identiques[nom] = duProjet;
    if (!aRemplacer || surCarte === connu(nom) || surCarte === duProjet) continue;
    remplaces.push({ nom: present.nom, octets });
  }
  return { remplaces, principalConserve, identiques };
}

// Whether an interrupted send can be offered for resume on the currently
// connected board and open project: scoped to both project id and board serial
// number so a student never resumes onto someone else's board.
export function repriseEnvoi(interrompu, { projet, numeroSerie, connectee }) {
  if (!connectee || !interrompu || !projet || !numeroSerie) return null;
  if (interrompu.projet !== projet.id || interrompu.carte !== numeroSerie) return null;
  if (!interrompu.restants?.length && !interrompu.enCours) return null;
  return interrompu;
}

export async function envoyerSurCarte(projet, dependances) {
  const { carte, session, stockage } = dependances;
  // Refused when a file is added; an older project may hold such names, and the
  // second one would silently replace the first.
  const vus = new Map();
  for (const { nom } of projet.fichiers) {
    const autre = vus.get(nom.toLowerCase());
    if (autre) {
      session.retenir({ erreur: TEXTES.envoiDoublon(autre, nom) });
      return { fin: 'refuse', valeur: null };
    }
    vus.set(nom.toLowerCase(), nom);
  }
  let aEnvoyer = projet;
  // noms: the files written; surCarte: the ones of the project on the board then.
  let noms = enOrdre(projet).map((f) => f.nom);
  let surCarte = noms;

  async function travail(outils) {
    const { repl, jeton, changer, dire, noter, remplace, continuer, texteAnnule } = outils;
    const ou = { projet: projet.id, carte: carte.numeroSerie };
    const envoyes = [];
    const restantsDe = () => noms.filter((n) => !envoyes.includes(n));
    const bilan = () => TEXTES.envoiBilan({ envoyes, restants: restantsDe() });
    noter({ projet: projet.id, carte: carte.numeroSerie, envoyes: [], restants: noms });
    dire(TEXTES.envoiVerification);
    // Once per connection: the board is at rest, MicroPython checked, and nothing
    // of the project is written yet (radio.mjs).
    await lireRadioUneFois(dependances.suivi, repl);

    let compare;
    try {
      const liste = await listerFlash(repl);
      compare = await fichiersRemplaces(projet, repl, liste, {
        connu: (nom) => lireEnvoi(ou, nom, stockage),
        continuer,
      });
    } catch (err) {
      await relireListe(outils, err);
      return { erreur: `${texteErreur(err)} ${bilan()}` };
    }
    const { remplaces, principalConserve, identiques } = compare;
    if (principalConserve) surCarte = noms.filter((n) => n !== FICHIER_PRINCIPAL);
    const dejaSurCarte = Object.keys(identiques).length > 0;
    if (principalConserve || dejaSurCarte) {
      const ecrits = (f) => surCarte.includes(f.nom) && !(f.nom in identiques);
      aEnvoyer = { ...projet, fichiers: projet.fichiers.filter(ecrits) };
      noms = surCarte.filter((n) => !(n in identiques));
      noter({
        restants: noms,
        ...(principalConserve && { principalConserve }),
        ...(dejaSurCarte && !noms.length && { dejaSurCarte: true }),
      });
    }
    if (continuer() && remplaces.length) {
      changer({ etape: 'question', message: null });
      const reponse = await dependances.demander('remplacement', {
        id: ID_EDITEUR,
        fichiers: remplaces,
      });
      if (remplace()) return null;
      if (reponse !== 'oui') return { message: texteAnnule() };
      changer({ etape: 'programme' });
    }

    // The board already has them: as if this send had written them.
    for (const [nom, valeur] of Object.entries(identiques)) retenirEnvoi(ou, nom, valeur, stockage);

    let erreur = null;
    let suite = null;
    const resultat = await envoyerProjet(aEnvoyer, repl, {
      continuer,
      surEtape: (nom) => {
        noter({ enCours: nom });
        dire(TEXTES.envoiEnCours(nom, noms.indexOf(nom) + 1, noms.length));
      },
      async surEcrit(nom, contenu) {
        envoyes.push(nom);
        noter({
          envoyes: [...envoyes],
          restants: noms.filter((n) => !envoyes.includes(n)),
          enCours: null,
        });
        retenirEnvoi(ou, nom, await empreinte(octetsDe(contenu)), stockage);
      },
      surErreur: (err) => {
        erreur = err;
      },
      avantRedemarrage: () => relireListe(outils),
      async redemarrer() {
        // From now on it is a program that runs: Arrêter stops it, and it may
        // change the files of the board.
        const { flash } = session.etat;
        noter({ programme: true, depuis: Date.now() });
        const sources = Object.freeze(
          surCarte
            .map((nom) => projet.fichiers.find((f) => f.nom === nom))
            .filter(Boolean)
            .map(({ nom, contenu }) => Object.freeze({ nom, contenu })),
        );
        session.retenir({
          lancement: {
            ...ou,
            fichiers: surCarte,
            sources,
            enMemoire: false,
            clavier: lisLeClavier(projet.fichiers),
          },
        });
        changer({
          message: noms.length ? TEXTES.envoiTermine : TEXTES.carteRedemarre,
          programmeParti: true,
          flash: listeAncienne(flash),
        });
        suite = await redemarrerEtSuivre({ repl, carte, session, jeton });
        return suite !== 'muet';
      },
    });
    if (remplace()) return null;
    const restants = restantsDe();
    if (suite === 'boucle') {
      session.retenir({ envoiInterrompu: null });
      return { boucle: true };
    }
    if (resultat === 'envoye') {
      session.retenir({ envoiInterrompu: null });
      return suite === 'arrete' ? null : { programme: suite };
    }
    if (suite === 'muet') {
      session.retenir({ envoiInterrompu: null });
      return { erreur: TEXTES.envoiSansRedemarrage };
    }
    if (erreur) {
      if (envoyes.length && restants.length) {
        session.retenir({
          envoiInterrompu: { ...ou, envoyes: [...envoyes], restants, enCours: null },
        });
      }
      await relireListe(outils, erreur);
      return { erreur: `${texteErreur(erreur)} ${bilan()}` };
    }
    // Arrêter, between two files.
    if (surCarte.length && envoyes.length === noms.length) {
      session.retenir({ envoiInterrompu: null });
      return { message: TEXTES.envoiCompletSansRedemarrage };
    }
    if (envoyes.length && restants.length) {
      session.retenir({
        envoiInterrompu: { ...ou, envoyes: [...envoyes], restants, enCours: null },
      });
    }
    await relireListe(outils);
    return { message: `${TEXTES.envoiArrete} ${bilan()}` };
  }

  return lancerTache({ type: 'envoi', projet, installer: true, vider: true, travail }, dependances);
}
