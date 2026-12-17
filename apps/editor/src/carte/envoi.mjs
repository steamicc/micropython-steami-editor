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

// The files of the board that sending the project would replace by something
// else: [{ nom, octets }], with the names of the board. connu(name): sha256 of
// what this project last sent there.
export async function fichiersRemplaces(projet, repl, liste, { connu, continuer = () => true }) {
  const remplaces = [];
  for (const { nom, contenu } of enOrdre(projet)) {
    // /flash is FAT: Capteurs.py and capteurs.py are the same file.
    const present = liste.find((f) => f.nom.toLowerCase() === nom.toLowerCase());
    if (!present) continue;
    if (present.dossier) throw new ErreurLecteur(TEXTES.envoiDossier(present.nom));
    if (!continuer()) return remplaces;
    const octets = await repl.lireFichier(`/flash/${present.nom}`);
    const surCarte = await empreinte(octets);
    if (surCarte === connu(nom) || surCarte === (await empreinte(octetsDe(contenu)))) continue;
    remplaces.push({ nom: present.nom, octets });
  }
  return remplaces;
}

export function envoyerSurCarte(projet, dependances, lancer) {
  const { carte, session, stockage } = dependances;
  const noms = enOrdre(projet).map((f) => f.nom);

  async function travail(outils) {
    const { repl, jeton, changer, dire, noter, remplace, continuer } = outils;
    const ou = { projet: projet.id, carte: carte.numeroSerie };
    const envoyes = [];
    const bilan = () =>
      TEXTES.envoiBilan({ envoyes, restants: noms.filter((n) => !envoyes.includes(n)) });
    noter({ envoyes: [], restants: noms });
    dire(TEXTES.envoiVerification);

    let remplaces;
    try {
      const liste = await repl.listerFichiers('/flash');
      remplaces = await fichiersRemplaces(projet, repl, liste, {
        connu: (nom) => lireEnvoi(ou, nom, stockage),
        continuer,
      });
    } catch (err) {
      await relireListe(outils, err);
      return { erreur: `${texteErreur(err)} ${bilan()}` };
    }
    if (continuer() && remplaces.length) {
      changer({ etape: 'question', message: null });
      const principal = projet.fichiers.find((f) => f.nom === FICHIER_PRINCIPAL);
      const reponse = await dependances.demander('remplacement', {
        id: ID_EDITEUR,
        fichiers: remplaces,
        principalVide:
          !principal?.contenu.trim() &&
          remplaces.some((f) => f.nom.toLowerCase() === FICHIER_PRINCIPAL),
      });
      if (remplace()) return null;
      if (reponse !== 'oui') return { message: TEXTES.envoiAnnule };
      changer({ etape: 'programme' });
    }

    let erreur = null;
    let suite = null;
    const resultat = await envoyerProjet(projet, repl, {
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
        changer({
          message: TEXTES.envoiTermine,
          programmeParti: true,
          flash: flash && { ...flash, aJour: false },
        });
        suite = await redemarrerEtSuivre({ repl, carte, session, jeton });
        return suite !== 'muet';
      },
    });
    if (remplace()) return null;
    if (resultat === 'envoye') return suite === 'arrete' ? null : { programme: suite };
    if (suite === 'muet') return { erreur: TEXTES.envoiSansRedemarrage };
    if (erreur) {
      await relireListe(outils, erreur);
      return { erreur: `${texteErreur(erreur)} ${bilan()}` };
    }
    // Arrêter, between two files.
    if (envoyes.length === noms.length) return { message: TEXTES.envoiCompletSansRedemarrage };
    await relireListe(outils);
    return { message: `${TEXTES.envoiArrete} ${bilan()}` };
  }

  return lancerTache(
    { type: 'envoi', projet, installer: true, vider: true, travail },
    dependances,
    lancer,
  );
}
