import { affichageProgression } from '@steamicc/board-connection/carte-logique';
import { erreurCarteAffichee, messageSession } from '@steamicc/board-connection/deroulement';
import { TEXTES } from '../textes/fr.mjs';
import { ID_EDITEUR, adapterTexte, avertissementFirmware } from './essai.mjs';
import { useAvertissementsCarte } from './useCarte.js';

const URL_REGLES_UDEV = 'https://wiki.steami.cc/docs/software/preparer/linux-udev';

// How a message names the button of the left panel.
const CITE_FICHIERS = `« ${TEXTES.carteLire} »`;

const TEXTES_REPRISE = {
  encours: TEXTES.repriseEnCours,
  suspendue: TEXTES.repriseSuspendue,
};

// What the board is doing, and its errors. Under the code, in the only panel
// that cannot be hidden, and under a side panel opened over it. children: shown
// first (no WebUSB). choisirCarte: « Essayer » is for the simulator.
// onMontrer: { fichiers, carte }, the functions that show the buttons named by a
// message; fichiers is null while they are in view.
export function MessagesCarte({ etatCarte, etatSession, choisirCarte, onMontrer, children }) {
  const { tache } = etatSession;
  const adapter = (texte) => adapterTexte(texte, tache, { choisirCarte });
  const message = TEXTES_REPRISE[etatSession.reprise?.etat] ?? adapter(messageSession(etatSession));
  // Already shown in the header and above the console: for screen readers only, which
  // are not told of those.
  const dejaDit = etatSession.etape === 'programme' && !etatSession.message && !etatSession.reprise;
  const boucle =
    etatSession.boucle &&
    !etatSession.erreur &&
    !etatSession.reprise &&
    ['repos', 'fini'].includes(etatSession.etape);
  const erreur = adapter(etatSession.erreur);
  // Unplugging a board that has its program is not an error.
  const brute =
    etatSession.message === TEXTES.envoiDeconnecte
      ? null
      : erreurCarteAffichee(etatCarte, etatSession, ID_EDITEUR);
  const erreurCarte = adapter(brute);
  const ancien = avertissementFirmware({ etatCarte, etatSession });
  // DAPLink or radio stack behind (radio.mjs): closed for the connection.
  const avertissements = useAvertissementsCarte();
  const lignes = etatCarte.connectee ? avertissements.lignes : [];
  const installe = etatSession.etape === 'installation' && etatCarte.occupee;
  const { valeur, texte } = affichageProgression(etatCarte.progression);
  const citeFichiers = [message, erreur, erreurCarte].some((t) => t?.includes(CITE_FICHIERS));
  const chemin = (libelle, montrer) => (
    <button type="button" className="bouton bouton-bordure bouton-petit" onClick={montrer}>
      {libelle}
    </button>
  );
  return (
    <div className="messages-carte">
      {children}
      {/* Always there: a live region added with its text is not announced. */}
      <div className="messages-ligne" aria-live="polite">
        {message && (
          <p className={dejaDit ? 'sr-seul' : 'message-carte message-carte-etat'}>{message}</p>
        )}
        {ancien && (
          <p className="message-carte message-carte-avertissement message-carte-fermable message-carte-ancien">
            {/* Under little code: short, as the box that the button opens says it whole. */}
            <span>{TEXTES.firmwareAncienBref}</span>
            {chemin(TEXTES.afficherCarte, onMontrer.carte)}
          </p>
        )}
        {lignes.map((ligne) => (
          <p
            key={ligne}
            className="message-carte message-carte-avertissement message-carte-fermable"
            data-avertissement={ligne}
          >
            <span>
              {TEXTES.avertissementsCarte[ligne]} <a href="#preparer">{TEXTES.preparerCarte}</a>
            </span>
            <button
              type="button"
              className="bouton bouton-bordure bouton-petit"
              onClick={() => avertissements.fermer(ligne)}
            >
              {TEXTES.fermerMessage}
            </button>
          </p>
        ))}
        {etatSession.remis && (
          <p className="message-carte">{TEXTES.carteRemis(etatSession.remis)}</p>
        )}
        {tache?.principalConserve && (
          <p className="message-carte">{TEXTES.envoiPrincipalConserve}</p>
        )}
        {tache?.dejaSurCarte && <p className="message-carte">{TEXTES.envoiDejaSurCarte}</p>}
        {erreur && <p className="message-carte message-carte-erreur">{erreur}</p>}
        {boucle && <p className="message-carte message-carte-erreur">{TEXTES.boucle}</p>}
        {erreurCarte && <p className="message-carte message-carte-erreur">{erreurCarte}</p>}
        {citeFichiers && onMontrer.fichiers && (
          <p className="message-carte">{chemin(TEXTES.afficherFichiers, onMontrer.fichiers)}</p>
        )}
        {etatSession.installationCoupee && (
          <p className="message-carte message-carte-erreur">
            {TEXTES.installationCoupee(choisirCarte)}
          </p>
        )}
        {brute && etatCarte.raison === 'acces-refuse' && (
          <p className="message-carte">
            <a href={URL_REGLES_UDEV} target="_blank" rel="noopener noreferrer">
              {TEXTES.reglesUdev}
            </a>
          </p>
        )}
      </div>
      {installe && (
        <div className="message-carte progression">
          <progress
            max="100"
            value={valeur ?? undefined}
            aria-label={TEXTES.progressionInstallation}
          />
          <span>{texte}</span>
        </div>
      )}
    </div>
  );
}
