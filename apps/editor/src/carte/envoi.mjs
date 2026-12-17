// "Envoyer sur la carte": the project goes into /flash, then the board
// restarts on it. Files of the board that are not in the project are never
// touched.
import { ErreurLecteur } from '@steamicc/board-connection/carte-logique';
import { FICHIER_PRINCIPAL } from '../projet/projet.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { lireEnvoi, retenirEnvoi } from './envoisConnus.mjs';
import { ID_EDITEUR } from './essai.mjs';
import { empreinte } from './firmware.mjs';
import { redemarrerEtSuivre } from './suivi.mjs';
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

// What sending the project would do to the files of the board:
// - remplaces: [{ nom, octets }], the ones replaced by something else, with the
//   names of the board;
// - principalConserve: the main.py of the project is empty (a file of the board
//   opened alone has such a one), the one of the board is not and must stay.
// connu(name): sha256 of what this project last sent there.
export async function fichiersRemplaces(projet, repl, liste, { connu, continuer = () => true }) {
  const remplaces = [];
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
    if (
      nom === FICHIER_PRINCIPAL &&
      estVide(contenu) &&
      !estVide(new TextDecoder().decode(octets))
    ) {
      principalConserve = true;
      continue;
    }
    const surCarte = await empreinte(octets);
    if (surCarte === connu(nom) || surCarte === (await empreinte(octetsDe(contenu)))) continue;
    remplaces.push({ nom: present.nom, octets });
  }
  return { remplaces, principalConserve };
}

export async function envoyerSurCarte(projet, dependances, lancer) {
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
  let noms = enOrdre(projet).map((f) => f.nom);

  async function travail(outils) {
    const { repl, jeton, changer, dire, noter, remplace, continuer } = outils;
    const ou = { projet: projet.id, carte: carte.numeroSerie };
    const envoyes = [];
    const bilan = () =>
      TEXTES.envoiBilan({ envoyes, restants: noms.filter((n) => !envoyes.includes(n)) });
    noter({ envoyes: [], restants: noms });
    dire(TEXTES.envoiVerification);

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
    const { remplaces, principalConserve } = compare;
    if (principalConserve) {
      const fichiers = projet.fichiers.filter((f) => f.nom !== FICHIER_PRINCIPAL);
      aEnvoyer = { ...projet, fichiers };
      noms = noms.filter((n) => n !== FICHIER_PRINCIPAL);
      noter({ restants: noms, principalConserve });
    }
    if (continuer() && remplaces.length) {
      changer({ etape: 'question', message: null });
      const reponse = await dependances.demander('remplacement', {
        id: ID_EDITEUR,
        fichiers: remplaces,
      });
      if (remplace()) return null;
      if (reponse !== 'oui') return { message: TEXTES.envoiAnnule };
      changer({ etape: 'programme' });
    }

    let erreur = null;
    let suite = null;
    const resultat = await envoyerProjet(aEnvoyer, repl, {
      continuer,
      surEtape: (nom) => dire(TEXTES.envoiEnCours(nom, noms.indexOf(nom) + 1, noms.length)),
      async surEcrit(nom, contenu) {
        envoyes.push(nom);
        noter({ envoyes: [...envoyes], restants: noms.filter((n) => !envoyes.includes(n)) });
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
        session.retenir({ lancement: { projet: projet.id, fichiers: noms, enMemoire: false } });
        changer({
          message: noms.length ? TEXTES.envoiTermine : TEXTES.carteRedemarre,
          programmeParti: true,
          flash: flash && { ...flash, aJour: false },
        });
        suite = await redemarrerEtSuivre({ repl, carte, session, jeton });
        return suite !== 'muet';
      },
    });
    if (remplace()) return null;
    if (suite === 'boucle') return { boucle: true };
    if (resultat === 'envoye') return suite === 'arrete' ? null : { programme: suite };
    if (suite === 'muet') return { erreur: TEXTES.envoiSansRedemarrage };
    if (erreur) {
      await relireListe(outils, erreur);
      return { erreur: `${texteErreur(erreur)} ${bilan()}` };
    }
    // Arrêter, between two files.
    if (noms.length && envoyes.length === noms.length)
      return { message: TEXTES.envoiCompletSansRedemarrage };
    await relireListe(outils);
    return { message: `${TEXTES.envoiArrete} ${bilan()}` };
  }

  return lancerTache(
    { type: 'envoi', projet, installer: true, vider: true, travail },
    dependances,
    lancer,
  );
}
