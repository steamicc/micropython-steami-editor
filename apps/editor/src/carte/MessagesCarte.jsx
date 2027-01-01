import { TEXTES } from '../textes/fr.mjs';
import { BOUCLE_MATERIELLE } from './boucle.mjs';
import { LienUdev } from './LienUdev.jsx';
import { phrasesDeLaCarte } from './phrases.mjs';
import { avertissementFirmware, messagesCarte } from './situation.mjs';
import { useAvertissementsCarte } from './useCarte.js';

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
export function MessagesCarte({
  etatCarte,
  etatSession,
  choisirCarte,
  onMontrer,
  repriseEnvoi = null,
  onReprendreEnvoi = null,
  onIgnorerReprise = null,
  children,
}) {
  const { tache } = etatSession;
  const { erreur, erreurCarte, progression, ...phrases } = phrasesDeLaCarte({
    etatCarte,
    etatSession,
    choisirCarte,
  });
  const message = TEXTES_REPRISE[etatSession.reprise?.etat] ?? phrases.message;
  const { dejaDit, boucle, installation: installe } = messagesCarte({ etatCarte, etatSession });
  const ancien = avertissementFirmware({ etatCarte, etatSession });
  // DAPLink or radio stack behind (radio.mjs): closed for the connection.
  const avertissements = useAvertissementsCarte();
  const lignes = etatCarte.connectee ? avertissements.lignes : [];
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
        {repriseEnvoi && onReprendreEnvoi && (
          <p className="message-carte message-carte-avertissement message-carte-fermable">
            <span>{TEXTES.envoiReprise(repriseEnvoi)}</span>
            <button
              type="button"
              className="bouton bouton-principal bouton-petit"
              onClick={onReprendreEnvoi}
            >
              {TEXTES.reprendreEnvoi}
            </button>
            {onIgnorerReprise && (
              <button
                type="button"
                className="bouton bouton-bordure bouton-petit"
                onClick={onIgnorerReprise}
              >
                {TEXTES.fermerMessage}
              </button>
            )}
          </p>
        )}
        {erreur && <p className="message-carte message-carte-erreur">{erreur}</p>}
        {boucle && (
          <p className="message-carte message-carte-erreur">
            {etatSession.boucle === BOUCLE_MATERIELLE ? TEXTES.boucleReset : TEXTES.boucle}
          </p>
        )}
        {erreurCarte && <p className="message-carte message-carte-erreur">{erreurCarte}</p>}
        {citeFichiers && onMontrer.fichiers && (
          <p className="message-carte">{chemin(TEXTES.afficherFichiers, onMontrer.fichiers)}</p>
        )}
        {etatSession.installationCoupee && (
          <p className="message-carte message-carte-erreur">
            {TEXTES.installationCoupee(choisirCarte)}
          </p>
        )}
        {erreurCarte && etatCarte.raison === 'acces-refuse' && (
          <p className="message-carte">
            <LienUdev raison={etatCarte.raison} />
          </p>
        )}
      </div>
      {installe && (
        <div className="message-carte progression">
          <progress
            max="100"
            value={progression.valeur ?? undefined}
            aria-label={TEXTES.progressionInstallation}
          />
          <span>{progression.texte}</span>
        </div>
      )}
    </div>
  );
}
