// Bouton « Vérifier la pile radio » sous un exemple BLE (EssayerExemple, ids
// BLE/…, avec WebUSB) : lit la pile radio de la carte par l'operator
// d'EasyFlash et, si elle manque ou n'est pas celle du wiki, propose de
// l'installer. Le déroulement vient du paquet @steamicc/board-connection
// (pile-radio), avec les libellés du wiki (deroulement.mjs) ; les règles
// d'affichage sont dans affichage.mjs ; ce fichier ne fait que l'afficher.
import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import LienWiki from '../wiki/LienWiki.jsx';
import useBaseUrl from '@docusaurus/useBaseUrl';
import { ETAT_INITIAL, carte } from '@steamicc/board-connection/carte';
import EtapesDaplink from '../essayer-exemple/EtapesDaplink.jsx';
import { verificationDaplink } from '@steamicc/board-connection/daplink';
import {
  TEXTE_DERNIERE_ETAPE_DAPLINK,
  boutonPileActif,
  contenuEncart,
  creerSuiviOperateur,
  doitAbandonner,
  issueFocus,
  lireForcer,
  masqueEncartEssayer,
  messageEtape,
  morceauxTexte,
  questionEnAttente,
  reporteDaplink,
  retenirCarte,
  retenirOnglet,
  texteDecompte,
} from './affichage.mjs';
import { ETAT_INITIAL_PILE } from '@steamicc/board-connection/pile-radio';
import { LIBELLES_WIKI, parcoursPile } from './deroulement.mjs';
import { relaisPile } from './etat.mjs';
import {
  estOccupee as estOccupeeMicroPython,
  sessionMicroPython,
} from '@steamicc/board-connection/deroulement';
import communs from '../essayer-exemple/styles.module.css';

// Une seule vérification par page (parcoursPile, comme la carte) : la carte
// reste retenue pendant le parcours, l'onglet aussi pendant l'installation
// (même si le bloc a disparu), et l'operator écrit est suivi pour l'état
// affiché sous l'exemple (voir affichage.mjs). Ce module n'est chargé que
// sous un exemple BLE (import dynamique d'EssayerExemple) : il branche alors
// le parcours et le suivi sur relaisPile, que lisent tous les blocs.
retenirCarte(parcoursPile, carte);
if (typeof window !== 'undefined') retenirOnglet(parcoursPile, window);
export const suiviOperateur = creerSuiviOperateur(parcoursPile);
relaisPile.brancher(parcoursPile, suiviOperateur);

const lireStockage = () => window.localStorage;

// Un essai MicroPython se prépare dans un bloc de la page : il tient la carte
// entre deux commandes, la vérification attend.
const microPythonOccupe = () => estOccupeeMicroPython(sessionMicroPython.etat);

// Question en attente sous le bloc : le focus y passe, pour que les lecteurs
// d'écran la lisent ; jamais sur le bouton d'action, qu'une touche Entrée de
// trop validerait. surReponse : le bouton cliqué va disparaître, le bloc
// reprend le focus ensuite.
function Encart({ encart, surReponse }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.focus();
  }, [encart]);
  const { paragraphes, boutons } = contenuEncart(encart);
  return (
    <div ref={ref} className={communs.encart} role="group" aria-label="Question" tabIndex={-1}>
      {paragraphes.map(({ texte, fort }) => (
        <p key={texte}>{fort ? <strong>{texte}</strong> : texte}</p>
      ))}
      <div className={communs.boutons}>
        {boutons.map(({ valeur, libelle, principal }) => (
          <button
            key={valeur}
            type="button"
            className={principal ? communs.bouton : communs.boutonSecondaire}
            onClick={() => {
              surReponse();
              if (reporteDaplink(encart, valeur)) verificationDaplink.reporter();
              parcoursPile.confirmer(valeur);
            }}
          >
            {libelle}
          </button>
        ))}
      </div>
    </div>
  );
}

// Message ou erreur du parcours : le renvoi vers EasyFlash est un lien vers
// la page « Avec DapLink-EasyFlash ». Les
// morceaux d'un texte ne changent pas d'ordre : la clé est leur rang.
function Texte({ texte }) {
  return morceauxTexte(texte).map(({ texte: morceau, lien }, i) =>
    lien ? (
      <LienWiki key={i} to={lien}>
        {morceau}
      </LienWiki>
    ) : (
      <React.Fragment key={i}>{morceau}</React.Fragment>
    ),
  );
}

export default function PileRadio({ id }) {
  const etatCarte = useSyncExternalStore(
    carte.abonner,
    () => carte.etat,
    () => ETAT_INITIAL,
  );
  const etat = useSyncExternalStore(
    parcoursPile.abonner,
    () => parcoursPile.etat,
    () => ETAT_INITIAL_PILE,
  );
  const urls = {
    dapjs: useBaseUrl('/vendor/dapjs-2.3.0/dap.umd.js'),
    operateur: useBaseUrl('/pile-radio/operateur.hex'),
    installation: useBaseUrl('/pile-radio/installation.hex'),
    index: useBaseUrl('/pile-radio/index.json'),
    daplink: useBaseUrl('/daplink/firmware.json'),
  };
  const essaiMicroPython = useSyncExternalStore(
    sessionMicroPython.abonner,
    microPythonOccupe,
    () => false,
  );
  const urlDaplinkBin = useBaseUrl('/daplink/firmware.bin');
  const boutonRef = useRef(null);
  // Le bouton cliqué (Vérifier grisé, réponse d'un encart, Plus tard)
  // disparaît ou se grise : le focus retombe sur la page. Quand le parcours
  // est fini, il revient sur « Vérifier la pile radio », comme pour
  // MicroPython.
  const focaliserApresRef = useRef(false);
  const focaliserApres = () => {
    focaliserApresRef.current = true;
  };
  // Étapes du DAPLink fermées par « Plus tard » : l'objet daplink du
  // parcours, qui change à chaque nouvelle vérification. Ces étapes ne
  // s'affichent qu'à la demande (« Mettre à jour le DAPLink… ») : un
  // « Plus tard » choisi avant dans l'encart du bouton Essayer ne les
  // masque pas.
  const [daplinkFerme, setDaplinkFerme] = useState(null);

  const actif = etat.id === id;
  const encart = actif ? etat.encart : null;
  const etapesDaplink = actif && etat.daplink !== null && etat.daplink !== daplinkFerme;
  const libre = boutonPileActif(etatCarte, etat, essaiMicroPython);

  // Bloc quitté (navigation) : sa vérification, question en attente ou
  // étape occupée, ne doit pas bloquer les boutons des autres pages. Lu au
  // démontage, pas à chaque rendu.
  useEffect(
    () => () => {
      if (doitAbandonner(parcoursPile.etat, id)) parcoursPile.annuler();
    },
    [id],
  );

  // Carte perdue pendant une question : le parcours s'arrête avec un message,
  // au lieu d'attendre une réponse qui ne servirait plus. On ne réagit qu'au
  // passage de connectée à déconnectée (la première question peut s'ouvrir
  // carte déconnectée, avant la connexion à la volée).
  const connecteeAvantRef = useRef(etatCarte.connectee);
  useEffect(() => {
    const vientDeSeDeconnecter = connecteeAvantRef.current && !etatCarte.connectee;
    connecteeAvantRef.current = etatCarte.connectee;
    if (vientDeSeDeconnecter && questionEnAttente(etat, id)) parcoursPile.annuler();
  }, [etatCarte.connectee, etat, id]);

  // Un seul encart d'étapes du DAPLink par page : tant que celles-ci sont
  // affichées, et pendant une vérification relancée après elles (voir
  // masqueEncartEssayer), celui du bouton Essayer se masque. Avant
  // l'affichage, pour que les deux ne soient jamais peints ensemble.
  const masqueRef = useRef(false);
  // Lu au rendu exprès : la décision dépend du masque du rendu d'avant.
  /* eslint-disable react-hooks/refs */
  const masque = masqueEncartEssayer({
    actif,
    etapesDaplink,
    etat,
    precedent: masqueRef.current,
  });
  /* eslint-enable react-hooks/refs */
  useLayoutEffect(() => {
    masqueRef.current = masque;
    if (!masque) return undefined;
    return verificationDaplink.afficherAutreEncart();
  }, [masque]);

  // La demande ne vit que le temps du parcours (voir issueFocus).
  useLayoutEffect(() => {
    if (!focaliserApresRef.current) return;
    const issue = issueFocus({ libre, question: Boolean(encart || etapesDaplink), etat });
    if (issue === 'attendre') return;
    focaliserApresRef.current = false;
    if (issue === 'oublier') return;
    const actuel = document.activeElement;
    if (actuel && actuel !== document.body) return;
    boutonRef.current?.focus();
  }, [libre, encart, etapesDaplink, etat]);

  function verifier() {
    focaliserApres();
    void parcoursPile.verifier(id, {
      carte,
      urls,
      microPythonOccupe,
      forcer: lireForcer(lireStockage),
      libelles: LIBELLES_WIKI,
    });
  }

  // Étapes du DAPLink fermées : leur message (« Suivre les étapes
  // ci-dessous… ») laisse place à l'invitation à téléverser l'exemple.
  const daplinkReporte = actif && etat.daplink !== null && etat.daplink === daplinkFerme;
  const message = actif ? messageEtape(etat, daplinkReporte) : null;
  const erreur = actif ? etat.erreur : null;
  const decompte = actif && etat.etape === 'attente' ? etat.decompte : null;

  return (
    <>
      <div className={communs.boutons}>
        <button
          ref={boutonRef}
          type="button"
          className={communs.boutonSecondaire}
          disabled={!libre}
          onClick={verifier}
        >
          Vérifier la pile radio
        </button>
      </div>
      {encart && <Encart encart={encart} surReponse={focaliserApres} />}
      {/* Messages avant les étapes du DAPLink : leur guide dit « Suivre les
          étapes ci-dessous ». */}
      <div className={communs.messages} aria-live="polite">
        {message && (
          <p className={communs.statut}>
            <Texte texte={message} />
          </p>
        )}
        {erreur && (
          <p className={communs.erreur}>
            <Texte texte={erreur} />
          </p>
        )}
      </div>
      {/* role="timer" : pas d'annonce à chaque seconde. */}
      {decompte !== null && (
        <p className={communs.statut} role="timer">
          {texteDecompte(decompte)}
        </p>
      )}
      {etapesDaplink && (
        <EtapesDaplink
          release={etat.daplink.release}
          href={urlDaplinkBin}
          derniereEtape={TEXTE_DERNIERE_ETAPE_DAPLINK}
          surPlusTard={() => {
            focaliserApres();
            setDaplinkFerme(etat.daplink);
            // Vaut aussi pour l'encart du bouton Essayer, jusqu'au
            // rechargement de la page.
            verificationDaplink.reporter();
          }}
        />
      )}
    </>
  );
}
