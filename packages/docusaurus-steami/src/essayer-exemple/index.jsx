import React, {
  Suspense,
  lazy,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import BrowserOnly from '@docusaurus/BrowserOnly';
import LienWiki from '../wiki/LienWiki.jsx';
import useBaseUrl from '@docusaurus/useBaseUrl';
import { usePluginData } from '@docusaurus/useGlobalData';
import { ETAT_INITIAL, carte } from '@steamicc/board-connection/carte';
import {
  ETAPE_CONFIRMATION,
  ETAPE_PRET,
  TITRE_CONFIRMATION,
  clicTeleverser,
  suiteReponse,
} from './confirmation.mjs';
import Encart, { confirmation as questionConfirmation } from './Encart.jsx';
import {
  ETAT_INITIAL_DAPLINK,
  encartVisible,
  verificationDaplink,
} from '@steamicc/board-connection/daplink';
import EtapesDaplink from './EtapesDaplink.jsx';
import { LimiteChargement } from './limite.mjs';
import {
  ETAT_INITIAL_PILE,
  TEXTE_PILE_INDISPONIBLE,
  controlesOccupes,
  erreurCarteVisible,
  estOccupee,
  operateurSurCarte,
  pileRadioVisible,
  relaisPile,
} from '../pile-radio/etat.mjs';
import {
  LIBELLES_STATUT,
  affichageProgression,
  etatWebUSB,
  messageStatut,
  statutCarte,
  voyantVisible,
} from '@steamicc/board-connection/carte-logique';
import {
  URL_REGLES_UDEV,
  estEnBas,
  idValide,
  nomFichier,
  sourceValide,
  telechargerExemple,
  urlBin,
} from './logique.mjs';
import TexteConsole from '../texte-console/index.jsx';
import BlocCode, { AccesConsole } from './BlocCode.jsx';
import styles from './styles.module.css';

// Bouton « Vérifier la pile radio » : chargé à la demande, seulement sous un
// exemple Bluetooth (pileRadioVisible : BLE/… de la bibliothèque, croquis du
// sample qui incluent STM32duinoBLE.h, liste fournie par le greffon wiki-croquis-ble du site).
// Les autres pages n'en chargent ni le code ni les effets de module (retenue de la carte et de l'onglet). Une
// fois chargé, il branche son parcours sur relaisPile (etat.mjs), que lisent
// les blocs de la page. S'il ne se charge pas, LimiteChargement le remplace
// par un message et l'exemple reste utilisable.
const PileRadio = lazy(() => import('../pile-radio/index.jsx'));

// confirmation : sans bouton « Téléverser », la question « Lancer quand même »
// n'existe pas ; ce qui est modifié reste dit avant le lien.
function Telechargement({ id, source, href, confirmation }) {
  // Un programme MakeCode n'a pas de .bin tout prêt : son lien l'ouvre dans l'éditeur.
  if (!href) return null;
  return (
    <>
      {confirmation && (
        <p className={styles.telechargement}>
          <strong>{TITRE_CONFIRMATION}</strong> {confirmation}
        </p>
      )}
      <p className={styles.telechargement}>
        <a href={href} download={nomFichier(id, source)}>
          Télécharger le .bin
        </a>{' '}
        Glisser ce fichier sur le lecteur STEAMI de la carte.
      </p>
    </>
  );
}

// État de la carte : pastille de couleur et libellé, jamais la couleur seule. Les blocs de
// programme ne le montrent pas quand la carte est déconnectée : c'est le cas ordinaire.
// Pas de région aria-live : chaque exemple de la page l'affiche, une
// annonce serait répétée autant de fois. Les annonces passent par les
// messages de l'exemple cliqué. libelle : remplace celui du statut (le
// composant MicroPython dit « installation » au lieu de « téléversement »).
export function EtatCarte({ statut, libelle }) {
  return (
    <p className={styles.etatCarte}>
      <span className={styles.pastille} data-statut={statut} aria-hidden="true" />
      Carte : {libelle ?? LIBELLES_STATUT[statut]}
    </p>
  );
}

// Voyant d'activité série : la clé change à chaque signal (au plus dix par
// seconde, voir activiteASignaler), ce qui recrée le voyant et rejoue son
// clignotement CSS. Avec « réduire les animations », il reste allumé dès que
// des données sont arrivées.
function VoyantSerie({ activite }) {
  const actif = activite > 0;
  return (
    <p className={styles.etatCarte}>
      <span
        key={activite}
        className={styles.voyant}
        data-actif={actif ? 'oui' : 'non'}
        aria-hidden="true"
      />
      Réception série : {actif ? 'données reçues' : 'en attente'}
    </p>
  );
}

// Barre native : les lecteurs d'écran en donnent la valeur. Tant que DAP.js
// n'a pas commencé à écrire, elle est indéterminée (pas d'attribut value) et
// annonce la préparation de la carte. Le texte écrit à côté est pour les yeux
// seulement : « Téléversement en cours… » est déjà annoncé. libelle : nom de
// la barre pour les lecteurs d'écran.
export function Progression({ progression, libelle = 'Progression du téléversement' }) {
  const { valeur, texte } = affichageProgression(progression);
  return (
    <div className={styles.progression}>
      <progress
        className={styles.barre}
        max={100}
        value={valeur ?? undefined}
        aria-label={libelle}
      />
      <span aria-hidden="true">{texte}</span>
    </div>
  );
}

// Aussi la barre d'un programme MakeCode (../blocs/MakeCode.jsx), qui donne alors :
// obtenir : rend les octets à écrire sur la carte (défaut : le .bin de href) ;
// apresReponse : appelé quand le lecteur a répondu « Lancer quand même » ;
// simuler : { bouton, panneau } de la carte simulée ; liens : à droite de la barre.
export function Controles({
  id,
  source,
  href,
  confirmation,
  obtenir = () => telechargerExemple(href),
  apresReponse,
  simuler,
  liens,
  children,
}) {
  const croquisBle = usePluginData('wiki-croquis-ble');
  const etat = useSyncExternalStore(
    carte.abonner,
    () => carte.etat,
    () => ETAT_INITIAL,
  );
  // Vérification de la pile radio (exemples BLE) : une seule par page, lue
  // par le relais (état initial tant que PileRadio n'est pas chargé). Tant
  // qu'elle tient la carte, Téléverser et Déconnecter sont inactifs sous
  // tous les exemples.
  const etatPile = useSyncExternalStore(
    relaisPile.abonner,
    () => relaisPile.etat,
    () => ETAT_INITIAL_PILE,
  );
  const idOperateur = useSyncExternalStore(
    relaisPile.abonner,
    () => relaisPile.idOperateur,
    () => null,
  );
  // DAPLink plus ancien que celui du wiki : un seul encart pour la page,
  // affiché sous l'exemple dont « Connecter la carte » a lancé la
  // vérification, même après un clic sous un autre. Il reste après une
  // déconnexion (redémarrage en MAINTENANCE pendant la mise à jour). Sur une
  // page BLE, il se masque tant que « Vérifier la pile radio » affiche ses
  // propres étapes du DAPLink (encartVisible).
  const etatDaplink = useSyncExternalStore(
    verificationDaplink.abonner,
    () => verificationDaplink.etat,
    () => ETAT_INITIAL_DAPLINK,
  );
  const pileOccupee = estOccupee(etatPile);
  const occupee = controlesOccupes(etat, etatPile);
  const urlDapjs = useBaseUrl('/vendor/dapjs-2.3.0/dap.umd.js');
  const urlFirmwareJson = useBaseUrl('/daplink/firmware.json');
  const urlFirmwareBin = useBaseUrl('/daplink/firmware.bin');
  const consoleRef = useRef(null);
  const essayerRef = useRef(null);
  // Question « Lancer quand même » en attente (exemple avec confirmation).
  const [etape, setEtape] = useState(ETAPE_PRET);
  // Une vérification du DAPLink a été lancée depuis ce bloc, depuis son
  // affichage : l'encart qui en sort prend le focus. Au retour sur une page
  // (navigation sans rechargement), l'encart d'une vérification plus ancienne
  // se réaffiche sans prendre le focus ni faire défiler la page.
  const [verifieIci, setVerifieIci] = useState(false);
  // Après « Déconnecter », le bouton cliqué disparaît : le focus passe à
  // « Essayer sur la carte » au lieu de retomber sur la page.
  const refocaliserRef = useRef(false);
  // Pendant une connexion ou un téléversement lancé depuis cet exemple, le
  // bouton cliqué est grisé : il perd le focus. À la fin de l'opération, le
  // focus revient sur « Essayer sur la carte » de cet exemple.
  const focaliserApresRef = useRef(false);
  // Le lecteur était-il en bas de la console à son dernier défilement ?
  const colleRef = useRef(true);

  // Statut et erreur ne s'affichent que sous l'exemple cliqué en dernier.
  // Vérification de la pile radio en erreur sous cet exemple : son message
  // remplace celui de la carte, qui parlerait de MicroPython.
  const clique = etat.dernierClic === id;
  const erreur = clique && erreurCarteVisible(etatPile, id) ? etat.erreur : null;
  const montrerConsole = etat.programmeActif === id && etat.lignes.length > 0;

  // La console suit les nouvelles lignes, sauf si le lecteur est remonté.
  useLayoutEffect(() => {
    const pre = consoleRef.current;
    if (!pre) {
      colleRef.current = true;
      return;
    }
    if (colleRef.current) pre.scrollTop = pre.scrollHeight;
  }, [etat.lignes, montrerConsole]);

  // Valeur de etat.connectee au rendu précédent, pour ne réagir qu'au passage
  // de connectée à déconnectée (et pas au montage du composant).
  const connecteeAvantRef = useRef(etat.connectee);

  useLayoutEffect(() => {
    const vientDeSeDeconnecter = connecteeAvantRef.current && !etat.connectee;
    connecteeAvantRef.current = etat.connectee;
    if (etat.connectee) return;
    if (refocaliserRef.current) {
      refocaliserRef.current = false;
      essayerRef.current?.focus();
      return;
    }
    // Carte débranchée hors de toute opération : « Déconnecter » disparaît.
    // Si le focus est retombé sur la page, il passe à « Essayer sur la carte »
    // de l'exemple cliqué en dernier.
    // Comportement non couvert par les tests (pas de rendu du composant).
    if (!vientDeSeDeconnecter || !clique) return;
    const actif = document.activeElement;
    if (actif && actif !== document.body) return;
    essayerRef.current?.focus();
  }, [etat.connectee, clique]);

  // Opération finie : le focus revient sur « Essayer sur la carte », seulement
  // si le focus est perdu (retombé sur la page) : s'il est ailleurs, le
  // lecteur l'y a mis.
  useLayoutEffect(() => {
    if (etat.occupee || !focaliserApresRef.current) return;
    focaliserApresRef.current = false;
    const actif = document.activeElement;
    if (actif && actif !== document.body) return;
    essayerRef.current?.focus();
  }, [etat.occupee, etat.connectee]);

  // Clic sur « Essayer sur la carte » : avec une confirmation, la question
  // s'ouvre et rien ne part (ni connexion ni envoi) avant « Lancer quand même ».
  function surClicEssayer() {
    const suite = clicTeleverser(confirmation);
    setEtape(suite.etape);
    if (suite.televerser) void essayer();
  }

  // Réponse à la question. La carte a pu être prise pendant qu'elle était
  // ouverte (autre exemple, vérification de la pile radio) : l'essai ne part
  // que si aucun transfert n'est en cours.
  function surReponse(reponse) {
    const libre = !carte.etat.occupee && !estOccupee(relaisPile.etat);
    const suite = suiteReponse(reponse, libre);
    setEtape(suite.etape);
    if (suite.televerser) apresReponse?.();
    if (suite.televerser) void essayer();
    // Rien ne démarre : aucun changement d'état ne rendra le focus, qui
    // retomberait sur la page quand l'encart disparaît.
    else if (suite.focaliserBouton) essayerRef.current?.focus({ preventScroll: true });
  }

  // Connecte la carte si besoin, vérifie le DAPLink (sans bloquer l'essai),
  // puis téléverse l'exemple.
  async function essayer() {
    focaliserApresRef.current = true;
    // Le programme de lecture de la pile radio va être remplacé. Une
    // vérification finie en erreur s'efface : l'erreur éventuelle de l'essai
    // doit se voir.
    relaisPile.oublierOperateur();
    relaisPile.oublierErreur();
    if (!carte.etat.connectee) {
      await carte.connecter(id, urlDapjs);
      if (!carte.etat.connectee) return;
      setVerifieIci(true);
      await verificationDaplink.verifier({
        id,
        numeroSerie: carte.numeroSerie,
        lireReponse: carte.lireReponseVersionDaplink,
        chargerEpingle: () => fetch(urlFirmwareJson).then((r) => r.json()),
      });
      if (!carte.etat.connectee) return;
    }
    await carte.televerser(id, obtenir);
  }

  // « Plus tard » retire l'encart, qui avait le focus : il revient sur
  // « Essayer sur la carte », comme pour PileRadio.
  function reporterDaplink() {
    verificationDaplink.reporter();
    essayerRef.current?.focus();
  }

  function deconnecter() {
    refocaliserRef.current = true;
    carte.deconnecter();
  }

  // Après une vérification de la pile radio, la carte garde l'operator, que
  // carte.mjs compte comme le programme de cet exemple : l'état affiché est
  // « connectée », sans « Programme téléversé. ». Pendant la vérification,
  // ses propres messages remplacent le statut.
  const operateur = operateurSurCarte(etat, idOperateur);
  const statutEtat = statutCarte(operateur ? { ...etat, programmeActif: null } : etat, id);
  // Téléversement lancé depuis cet exemple, téléchargement du .bin compris.
  const televersement = clique && statutEtat === 'televersement';
  const statut = operateur || (pileOccupee && etatPile.id === id) ? null : messageStatut(etat, id);

  const afficherConfirmation = etape === ETAPE_CONFIRMATION && Boolean(confirmation);
  const afficherDaplink = encartVisible(etatDaplink, id);
  const afficherPile = pileRadioVisible(id, source, croquisBle);
  const aDesDetails = Boolean(
    afficherConfirmation || televersement || statut || erreur || afficherDaplink || afficherPile,
  );

  return (
    <>
      <div className={styles.barreCommandes}>
        <div className={styles.boutons}>
          {simuler?.bouton}
          <button
            ref={essayerRef}
            type="button"
            // Un seul bouton plein par bloc : « Simuler », quand il est là.
            className={simuler ? styles.boutonSecondaire : styles.bouton}
            disabled={occupee}
            onClick={surClicEssayer}
          >
            Essayer sur la carte
          </button>
          {etat.connectee && (
            /* Libère la carte tout de suite, pour un Codespace ou l'Arduino
              IDE ; grisé pendant un téléversement ou une vérification de la
              pile radio, qu'il ne faut pas couper. */
            <button
              type="button"
              className={styles.boutonSecondaire}
              disabled={occupee}
              onClick={deconnecter}
            >
              Déconnecter
            </button>
          )}
          {children && montrerConsole && <AccesConsole consoleRef={consoleRef} />}
        </div>
        <div className={styles.indicateurs}>
          {statutEtat !== 'deconnectee' && <EtatCarte statut={statutEtat} />}
          {voyantVisible(etat, id) && <VoyantSerie activite={etat.activite} />}
        </div>
        {liens}
      </div>
      <div className={aDesDetails ? styles.details : styles.detailsVide}>
        {afficherConfirmation && (
          <Encart
            {...questionConfirmation(confirmation)}
            ouverture={etape}
            blocRef={essayerRef}
            surReponse={surReponse}
          />
        )}
        {televersement && <Progression progression={etat.progression} />}
        <div className={styles.messages} aria-live="polite">
          {statut && <p className={styles.statut}>{statut}</p>}
          {erreur && <p className={styles.erreur}>{erreur}</p>}
          {erreur && etat.raison === 'acces-refuse' && (
            <p>
              <LienWiki to={URL_REGLES_UDEV}>Linux : accès à la carte</LienWiki>
            </p>
          )}
        </div>
        {afficherDaplink && (
          <EtapesDaplink
            release={etatDaplink.release}
            href={urlFirmwareBin}
            surPlusTard={reporterDaplink}
            prendreFocus={verifieIci}
            derniereEtape="Cliquer sur « Essayer sur la carte »."
          />
        )}
        {/* WebUSB peut exister mais être inutilisable (poste géré, Linux sans
          règle udev) : après une erreur, le .bin reste accessible. */}
        {erreur && (
          <Telechargement id={id} source={source} href={href} confirmation={confirmation} />
        )}
        {afficherPile && (
          <LimiteChargement message={TEXTE_PILE_INDISPONIBLE} className={styles.erreur}>
            <Suspense fallback={null}>
              <PileRadio id={id} />
            </Suspense>
          </LimiteChargement>
        )}
      </div>
      {simuler?.panneau}
      <BlocCode>{children}</BlocCode>
      {montrerConsole && (
        // Région nommée et accessible au clavier pour défiler ; pas role="log",
        // qui ferait lire cinq lignes par seconde.
        <pre
          ref={consoleRef}
          className={children ? styles.console : styles.consoleSeule}
          role="region"
          aria-label="Console série"
          tabIndex={0}
          onScroll={(evenement) => {
            colleRef.current = estEnBas(evenement.currentTarget);
          }}
        >
          <TexteConsole texte={etat.lignes.join('\n')} />
        </pre>
      )}
    </>
  );
}

function Secours({ children, ...props }) {
  return (
    <>
      <div className={styles.controles} data-pagefind-ignore>
        <Telechargement {...props} />
      </div>
      <BlocCode>{children}</BlocCode>
    </>
  );
}

function ControlesOuTelechargement(props) {
  const etat = etatWebUSB(navigator, window.top === window.self);
  return etat === 'ok' ? <Controles {...props} /> : <Secours {...props} />;
}

// id : « COMPOSANT/NomExemple », par exemple « VL53L1X/GestureDetection »
// (bibliothèque) ou « ecran/jauge » (sample).
// source : 'bibliotheque' (défaut) ou 'sample' (dépôt arduino-steami-sample).
// confirmation : ce que le croquis modifie durablement sur la carte (facultatif) ;
// le clic sur « Téléverser » demande alors « Lancer quand même » (comme
// `python run confirm="…"` dans EssayerMicroPython). Sans WebUSB, seul le .bin
// est proposé, sans question : le texte s'affiche avant le lien.
export default function EssayerExemple({ id, source = 'bibliotheque', confirmation, children }) {
  const href = useBaseUrl(urlBin(String(id), source) ?? '');
  if (!sourceValide(source)) {
    return <p className={styles.erreur}>Source d'exemple inconnue : {String(source)}</p>;
  }
  if (!idValide(id, source)) {
    return <p className={styles.erreur}>Exemple inconnu : {String(id)}</p>;
  }
  return (
    <div className={children ? styles.exempleAvecCode : styles.essayer}>
      <BrowserOnly
        fallback={
          <Secours id={id} source={source} href={href} confirmation={confirmation}>
            {children}
          </Secours>
        }
      >
        {() => (
          <ControlesOuTelechargement
            id={id}
            source={source}
            href={href}
            confirmation={confirmation || undefined}
          >
            {children}
          </ControlesOuTelechargement>
        )}
      </BrowserOnly>
    </div>
  );
}
