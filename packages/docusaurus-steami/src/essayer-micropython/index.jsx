// Bouton « Essayer sur la carte » pour un bloc de code MicroPython : lance le
// programme en RAM par le REPL brut, sans l'enregistrer. Le déroulement
// (confirmation, DAPLink, sondage, installation, fichiers, lancement, arrêt)
// est dans deroulement.mjs ; ce fichier ne fait que l'afficher.
//
// Inséré par le plugin remark des blocs exécutables (enregistré dans
// src/theme/MDXComponents du site, sans import dans les pages) :
// <EssayerMicroPython id="…" code="…" fichiers='[{"nom":"pins.py","contenu":"…"}]'
//   confirmation="…" exemple="<page>/<exemple>" dependances='["jacdac"]'
//   simulation='{"consigne":"…","lecture":{…}}' />
import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import BrowserOnly from '@docusaurus/BrowserOnly';
import LienWiki from '../wiki/LienWiki.jsx';
import useBaseUrl from '@docusaurus/useBaseUrl';
import { usePluginData } from '@docusaurus/useGlobalData';
import { ETAT_INITIAL, carte } from '@steamicc/board-connection/carte';
import { EtatCarte, Progression } from '../essayer-exemple/index.jsx';
import BlocCode, { AccesConsole, CodeReplie } from '../essayer-exemple/BlocCode.jsx';
import Encart, { confirmation as questionConfirmation } from '../essayer-exemple/Encart.jsx';
import EtapesDaplink from '../essayer-exemple/EtapesDaplink.jsx';
import { etatWebUSB } from '@steamicc/board-connection/carte-logique';
import { URL_REGLES_UDEV, estEnBas } from '../essayer-exemple/logique.mjs';
import {
  TEXTE_DUREE_INSTALLATION,
  TEXTE_EFFACEMENT,
  texteInstallation,
  texteMiseAJourDaplink,
} from '@steamicc/board-connection/micropython-logique';
import {
  annexesPourVittascience,
  consoleGardee,
  dependancesPour,
  lienEditeur,
  lienProjet,
  lienVittascience,
  lireDependances,
  modeVittascience,
} from './logique.mjs';
import { creerCourbes } from '@steamicc/board-connection/courbes';
import { creerRepl } from '@steamicc/board-connection/repl';
import {
  ETAT_INITIAL_PILE,
  controlesOccupes,
  estOccupee as estOccupeePile,
  relaisPile,
} from '../pile-radio/etat.mjs';
import {
  SESSION_INITIALE,
  TEXTE_AUTRE_CAUSE,
  abandonnerBloc,
  arreter,
  chargerEpingles,
  erreurCarteAffichee,
  essayer,
  estOccupee,
  lireFichiers,
  messageSession,
  peutArreter,
  sessionMicroPython,
  signalerDeconnexion,
  statutPastille,
  texteConsole,
} from '@steamicc/board-connection/deroulement';
import Courbes from '../courbes/index.jsx';
import { sessionAvecCourbes } from '../courbes/session.mjs';
import { commander, etatSaisie } from './commande.mjs';
import { explicationDe } from './explication.mjs';
import TexteConsole from '../texte-console/index.jsx';
import Saisie from './Saisie.jsx';
import useSimuler, { fermerSimulation } from '../simuler/index.jsx';
import demo from '@site/demo.json';
import communs from '../essayer-exemple/styles.module.css';
import styles from './styles.module.css';

// Session de la page (deroulement.mjs) : elle vit aussi longtemps que
// l'onglet ; PileRadio lit son état occupé.
const session = sessionMicroPython;
// Les nombres qu'affiche le programme de cette session.
const courbes = creerCourbes();
const sessionDuProgramme = sessionAvecCourbes(session, courbes);

const nouveauRepl = () =>
  creerRepl({
    ecrire: (octets) => carte.ecrireSerie(octets),
    ecouter: (fn) => carte.ecouterSerie(fn),
  });

const TEXTE_INTERROMPUE =
  'Commande interrompue. La mémoire de la carte est remise à zéro : relancer le programme pour retrouver ses variables.';

// Versions épinglées, lues une fois par page ; relues après un échec.
let epinglesEnCours = null;
function epingles(urls) {
  epinglesEnCours ??= chargerEpingles(urls).catch((err) => {
    epinglesEnCours = null;
    throw err;
  });
  return epinglesEnCours;
}

// Sans WebUSB (Firefox, Safari, aperçu dans un cadre) : pas de bouton.
function SansWebUSB() {
  return (
    <p className={styles.sansWebUSB}>
      Pour lancer ce programme sur la carte, utiliser{' '}
      <LienWiki to="/docs/software/micropython/outils/thonny">Thonny</LienWiki> ou{' '}
      <LienWiki to="/docs/software/micropython/outils/mpremote">mpremote</LienWiki> (le bouton «
      Essayer sur la carte » demande Chrome ou Edge).
    </p>
  );
}

// « Ouvrir dans STeaMi Python · Vittascience » : deux liens discrets, à côté des boutons qui
// lancent le programme ici. Présents sans WebUSB et au rendu serveur aussi. Rien si le programme ne
// s'ouvre dans aucun des deux.
// - STeaMi Python : l'aperçu de l'exemple pour un programme du sample, un nouveau projet pour les
//   autres ;
// - Vittascience : avec son simulateur, utilisable sans carte. Les fichiers annexes accompagnent le
//   programme s'ils sont des modules Python ; sinon, pas de lien. En mode blocs (<Blocs>), le lien
//   ouvre l'éditeur de blocs.
function OuvrirDans({ code, fichiers, vittascience, exemple, projet }) {
  const editeurs = [];
  if (exemple || projet) {
    editeurs.push(['STeaMi Python', exemple ? lienEditeur(exemple) : lienProjet(projet)]);
  }
  if (vittascience && annexesPourVittascience(fichiers)) {
    editeurs.push([
      'Vittascience',
      lienVittascience(code, fichiers, modeVittascience(vittascience)),
    ]);
  }
  if (editeurs.length === 0) return null;
  return (
    <p className={styles.ouvrirDans}>
      Ouvrir dans{' '}
      {editeurs.map(([nom, href], i) => (
        <React.Fragment key={nom}>
          {i > 0 && ' · '}
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Ouvrir dans ${nom} (nouvel onglet)`}
          >
            {nom}
          </a>
        </React.Fragment>
      ))}
    </p>
  );
}

// Question en attente sous le bloc (encart partagé avec EssayerExemple) :
// surReponse : le bouton cliqué va disparaître, le bloc reprend le focus
// ensuite.
function QuestionSession({ encart, surReponse, blocRef }) {
  const { type, donnees } = encart;
  let contenu;
  let boutons;
  if (type === 'confirmation') {
    ({ contenu, boutons } = questionConfirmation(donnees.texte));
  } else if (type === 'daplink') {
    contenu = <p>{texteMiseAJourDaplink(donnees.release)}</p>;
    boutons = [
      ['oui', 'Mettre à jour…'],
      ['plus-tard', 'Plus tard'],
    ];
  } else {
    contenu = (
      <>
        <p>{texteInstallation(donnees.version, donnees.raison)}</p>
        <p>{TEXTE_DUREE_INSTALLATION}</p>
        <p>
          <strong>{TEXTE_EFFACEMENT}</strong>
        </p>
        {donnees.autreCause && <p>{TEXTE_AUTRE_CAUSE}</p>}
      </>
    );
    boutons = [
      ['oui', `Installer MicroPython ${donnees.version}`],
      ['non', 'Annuler'],
    ];
  }
  return (
    <Encart
      contenu={contenu}
      boutons={boutons}
      ouverture={encart}
      blocRef={blocRef}
      surReponse={(valeur) => {
        surReponse();
        session.repondre(valeur);
      }}
    />
  );
}

// Sortie du programme ; l'erreur Python (traceback) est mise en évidence. La
// console suit la sortie, sauf si le lecteur est remonté pour relire.
function Console({ sortie, traceback, consoleRef, avecCode, avecSaisie }) {
  const colleRef = useRef(true);
  useLayoutEffect(() => {
    const pre = consoleRef.current;
    if (pre && colleRef.current) pre.scrollTop = pre.scrollHeight;
  }, [consoleRef, sortie, traceback]);
  return (
    // Région nommée et accessible au clavier pour défiler ; pas role="log",
    // qui ferait lire chaque ligne d'un programme bavard.
    <pre
      ref={consoleRef}
      className={`${avecCode ? communs.console : communs.consoleSeule} ${avecSaisie ? styles.consoleOuverte : ''}`}
      role="region"
      aria-label="Console MicroPython"
      tabIndex={0}
      onScroll={(evenement) => {
        colleRef.current = estEnBas(evenement.currentTarget);
      }}
    >
      <TexteConsole texte={texteConsole(sortie)} />
      {traceback && <span className={styles.traceback}>{texteConsole(traceback)}</span>}
    </pre>
  );
}

// Ce que veut dire l'erreur affichée au-dessus, dans la console (explication.mjs).
function Explication({ traceback, fichiers }) {
  const explication = explicationDe(traceback, fichiers);
  return (
    // Toujours là : une région ajoutée avec son texte n'est pas annoncée.
    <div aria-live="polite">
      {explication && (
        <div className={styles.explication}>
          <p>
            <strong>
              {explication.lieu && `${explication.lieu} : `}
              {explication.titre}
            </strong>
          </p>
          <p>{explication.conseil}</p>
        </div>
      )}
    </div>
  );
}

function Controles({
  id,
  code,
  fichiers,
  dependances,
  confirmation,
  urls,
  vittascience,
  exemple,
  projet,
  simulation,
  children,
}) {
  const etatCarte = useSyncExternalStore(
    carte.abonner,
    () => carte.etat,
    () => ETAT_INITIAL,
  );
  const etat = useSyncExternalStore(
    session.abonner,
    () => session.etat,
    () => SESSION_INITIALE,
  );
  // Vérification de la pile radio (exemples BLE), une seule par page : tant
  // qu'elle tient la carte, même entre deux commandes et pendant l'attente du
  // FUS, Essayer et Déconnecter sont inactifs ici aussi (une navigation vers
  // une page MicroPython ne l'arrête pas une fois DELETE envoyé).
  const etatPile = useSyncExternalStore(
    relaisPile.abonner,
    () => relaisPile.etat,
    () => ETAT_INITIAL_PILE,
  );
  const actif = etat.actif === id;
  const essayerRef = useRef(null);
  const consoleRef = useRef(null);
  // Le bouton cliqué (Essayer grisé, réponse d'un encart, Arrêter,
  // Déconnecter, Plus tard) disparaît ou se grise : le focus retombe sur la
  // page. Quand le bloc est de nouveau libre, il revient sur « Essayer sur la
  // carte », comme dans EssayerExemple.
  const focaliserApresRef = useRef(false);
  const focaliserApres = () => {
    focaliserApresRef.current = true;
  };

  // Carte absente alors qu'un programme ou une question l'attend (débranchée,
  // libérée, y compris pendant qu'aucun bloc n'était affiché) : l'essai se
  // termine avec un message.
  useEffect(() => {
    if (!actif || etatCarte.connectee) return;
    if (peutArreter(etat) || etat.etape === 'arret' || etat.etape === 'question') {
      signalerDeconnexion(session);
    }
  }, [etatCarte.connectee, actif, etat]);

  // Bloc quitté (navigation) : son essai en préparation ou sa question en
  // attente ne doit pas bloquer les boutons des autres pages.
  useEffect(() => () => abandonnerBloc(session, id), [id]);

  // Installation en cours : fermer ou recharger la page la couperait et
  // laisserait la carte sans firmware. Le navigateur demande confirmation.
  const installation = actif && etat.etape === 'installation';
  useEffect(() => {
    if (!installation) return undefined;
    const retenir = (evenement) => {
      evenement.preventDefault();
      evenement.returnValue = '';
    };
    window.addEventListener('beforeunload', retenir);
    return () => window.removeEventListener('beforeunload', retenir);
  }, [installation]);

  function lancer() {
    // Un seul programme à la fois : la carte simulée laisse la place à la vraie.
    fermerSimulation();
    focaliserApres();
    void essayer(
      { id, code, fichiers, confirmation, dependances },
      {
        carte,
        creerRepl: nouveauRepl,
        session: sessionDuProgramme,
        demander: session.demander,
        epingles: () => epingles(urls),
        urls: { dapjs: urls.dapjs, firmware: urls.firmware },
        // Relu au moment d'agir : le clic peut partir avant le rendu.
        pileOccupee: () => estOccupeePile(relaisPile.etat),
      },
    );
  }

  // Arrêter remet MicroPython à zéro : les variables sont perdues, il faut le dire.
  async function interrompreCommande() {
    const { jeton } = session;
    if (await arreter({ session })) session.changer(jeton, { message: TEXTE_INTERROMPUE });
  }

  // Les pages en blocs s'adressent à qui n'écrit pas de Python.
  const avecSaisie = vittascience !== 'blocs';
  const occupee = estOccupee(etat) || controlesOccupes(etatCarte, etatPile);
  // 'televersement' : la carte est réservée par l'installation de MicroPython.
  // Une commande de la ligne « >>> » n'est pas un programme : ni pastille ni
  // bouton Arrêter, qui clignoteraient à chaque commande (Saisie a le sien).
  const enCommande = actif && Boolean(etat.commande);
  const statut = statutPastille(etatCarte, enCommande ? { ...etat, etape: 'fini' } : etat, id);
  const message = actif && !enCommande ? messageSession(etat) : null;
  const erreur = actif ? etat.erreur : null;
  // Erreur de la connexion partagée, avec les mots de ce bouton (voir
  // traduireMessageCarte).
  const erreurCarte = erreurCarteAffichee(etatCarte, etat, id);
  const encart = etat.encart?.donnees.id === id ? etat.encart : null;
  // Le simulateur recharge la page, ce qui couperait la carte.
  const simuler = useSimuler({
    ...{ id, code, fichiers, simulation, occupee },
    ...{ version: demo.version, classes: communs },
    connectee: etatCarte.connectee,
    blocage() {
      if (estOccupee(session.etat) || controlesOccupes(carte.etat, relaisPile.etat)) {
        return 'occupee';
      }
      return carte.etat.connectee ? 'carte' : null;
    },
  });
  const etapesDaplink = actif && etat.daplink;

  useLayoutEffect(() => {
    if (!focaliserApresRef.current || occupee) return;
    // Une question ou les étapes du DAPLink prennent elles-mêmes le focus.
    if (encart || etapesDaplink) {
      focaliserApresRef.current = false;
      return;
    }
    focaliserApresRef.current = false;
    const actuel = document.activeElement;
    if (actuel && actuel !== document.body) return;
    // Sans défilement : la page est déjà revenue à sa position (Encart).
    essayerRef.current?.focus({ preventScroll: true });
  }, [occupee, encart, etapesDaplink, etat.etape, etatCarte.connectee]);
  // Retenu d'un rendu à l'autre : l'étape seule ne dit pas si un programme a tourné.
  const [gardee, setGardee] = useState(false);
  const aGarder = consoleGardee(gardee, { actif, etape: etat.etape });
  if (aGarder !== gardee) setGardee(aGarder);
  const montrerConsole = actif && (etat.sortie !== '' || etat.traceback !== null || aGarder);

  const afficherProgression = installation && etatCarte.occupee;
  const aDesDetails = Boolean(
    encart || etapesDaplink || afficherProgression || message || erreur || erreurCarte,
  );

  return (
    <>
      <div className={`${communs.barreCommandes} ${simuler.ouverte ? styles.barreLibre : ''}`}>
        <div className={communs.boutons}>
          {simuler.bouton}
          <button
            ref={essayerRef}
            type="button"
            // Un seul bouton plein par bloc : « Simuler », quand il est là.
            className={simuler.bouton ? communs.boutonSecondaire : communs.bouton}
            disabled={occupee}
            onClick={lancer}
          >
            Essayer sur la carte
          </button>
          {actif && peutArreter(etat) && !enCommande && (
            <button
              type="button"
              className={communs.boutonSecondaire}
              onClick={() => {
                focaliserApres();
                void arreter({ session });
              }}
            >
              Arrêter
            </button>
          )}
          {etatCarte.connectee && (
            // Libère la carte pour Thonny, mpremote ou un Codespace.
            <button
              type="button"
              className={communs.boutonSecondaire}
              disabled={occupee}
              onClick={() => {
                focaliserApres();
                void carte.deconnecter();
              }}
            >
              Déconnecter
            </button>
          )}
          {children && montrerConsole && <AccesConsole consoleRef={consoleRef} />}
        </div>
        {statut !== 'deconnectee' && (
          <div className={communs.indicateurs}>
            <EtatCarte
              statut={statut}
              libelle={statut === 'televersement' ? 'installation' : undefined}
            />
          </div>
        )}
        <OuvrirDans {...{ code, fichiers, vittascience, exemple, projet }} />
      </div>
      <div className={aDesDetails ? communs.details : communs.detailsVide}>
        {encart && (
          <QuestionSession encart={encart} surReponse={focaliserApres} blocRef={essayerRef} />
        )}
        {etapesDaplink && (
          <EtapesDaplink
            release={etat.daplink.release}
            href={urls.daplinkBin}
            surPlusTard={() => {
              focaliserApres();
              session.reporterDaplink();
            }}
          />
        )}
        {afficherProgression && (
          <Progression
            progression={etatCarte.progression}
            libelle="Progression de l'installation"
          />
        )}
        <div className={communs.messages} aria-live="polite">
          {message && <p className={communs.statut}>{message}</p>}
          {erreur && <p className={communs.erreur}>{erreur}</p>}
          {erreurCarte && <p className={communs.erreur}>{erreurCarte}</p>}
          {erreurCarte && etatCarte.raison === 'acces-refuse' && (
            <p>
              <LienWiki to={URL_REGLES_UDEV}>Linux : accès à la carte</LienWiki>
            </p>
          )}
        </div>
      </div>
      {simuler.panneau}
      <BlocCode>{children}</BlocCode>
      {montrerConsole && (
        <Console
          sortie={etat.sortie}
          traceback={etat.traceback}
          consoleRef={consoleRef}
          avecCode={Boolean(children)}
          avecSaisie={avecSaisie}
        />
      )}
      {montrerConsole && avecSaisie && (
        <Saisie
          etat={etatSaisie({ etatCarte, etat, pileOccupee: estOccupeePile(etatPile) })}
          dansLeBloc={Boolean(children)}
          envoyer={(texte) =>
            commander(texte, {
              carte,
              session,
              creerRepl: nouveauRepl,
              pileOccupee: () => estOccupeePile(relaisPile.etat),
            })
          }
          interrompre={() => void interrompreCommande()}
        />
      )}
      {montrerConsole && <Explication traceback={etat.traceback} fichiers={fichiers} />}
      {montrerConsole && (
        <div className={styles.courbes}>
          <Courbes
            courbes={courbes}
            nom={exemple?.split('/').at(-1) ?? 'mesures'}
            classeBouton={communs.boutonSecondaire}
          />
        </div>
      )}
    </>
  );
}

// simulation : seulement une fois la page prête. Le rendu serveur (repli de BrowserOnly) n'a pas de
// bouton « Simuler », qui n'y ferait rien.
function Secours({ id, code, fichiers, vittascience, exemple, projet, simulation, children }) {
  const simuler = useSimuler({
    ...{ id, code, fichiers, simulation },
    ...{ version: demo.version, classes: communs },
  });
  return (
    <>
      <div className={communs.controles} data-pagefind-ignore>
        {simuler.bouton && <div className={communs.boutons}>{simuler.bouton}</div>}
        <OuvrirDans {...{ code, fichiers, vittascience, exemple, projet }} />
        <SansWebUSB />
      </div>
      {simuler.panneau}
      <BlocCode>{children}</BlocCode>
    </>
  );
}

function ControlesOuRenvoi(props) {
  if (etatWebUSB(navigator, window.top === window.self) !== 'ok') {
    return (
      <Secours
        id={props.id}
        code={props.code}
        fichiers={props.fichiers}
        vittascience={props.vittascience}
        exemple={props.exemple}
        projet={props.projet}
        simulation={props.simulation}
      >
        {props.children}
      </Secours>
    );
  }
  return <Controles {...props} />;
}

// id : identifiant du bloc dans la page ; code : le programme ; fichiers :
// JSON des fichiers annexes (facultatif) ; confirmation : ce que le programme
// modifie durablement (facultatif, demande « Lancer quand même ») ;
// vittascience : false retire le lien « Ouvrir dans Vittascience » ; 'blocs'
// l'ouvre dans l'éditeur de blocs (<Blocs>) ;
// exemple : `<page>/<exemple>` d'un programme du sample, pour le lien
// « Ouvrir dans STeaMi Python » (facultatif) ;
// projet : à défaut, le programme encodé pour ce même lien (plugins/projet-editeur du site) ;
// dependances : JSON des noms des bibliothèques à installer sur la carte avant le
// programme (facultatif, voir plugins/bibliotheques du site) ; l'interface de
// Vittascience ne les connaît pas : pas de lien vers elle dans ce cas ;
// simulation : JSON { consigne, lecture } d'un bloc marqué `simuler`, pour le bouton « Simuler »
// (facultatif, voir @steamicc/docusaurus-steami) ;
// replie : nombre de lignes du programme quand son code est replié (marque `replie` du bloc) ;
// children : corps personnalisé à la place du bloc de code (<Blocs>).
export default function EssayerMicroPython({
  id,
  code,
  fichiers,
  confirmation,
  dependances,
  vittascience: lienVoulu = true,
  exemple,
  projet,
  simulation,
  replie,
  children: corps,
}) {
  const children = corps && replie ? <CodeReplie lignes={replie}>{corps}</CodeReplie> : corps;
  const urls = {
    dapjs: useBaseUrl('/vendor/dapjs-2.3.0/dap.umd.js'),
    firmware: useBaseUrl('/micropython/firmware.bin'),
    micropython: useBaseUrl('/micropython/index.json'),
    daplink: useBaseUrl('/daplink/firmware.json'),
    daplinkBin: useBaseUrl('/daplink/firmware.bin'),
  };
  const index = usePluginData('wiki-bibliotheques');
  const baseBibliotheques = useBaseUrl('/micropython/lib/');
  const liste = lireFichiers(fichiers);
  const noms = lireDependances(dependances);
  if (
    typeof id !== 'string' ||
    !id ||
    typeof code !== 'string' ||
    liste === null ||
    noms === null
  ) {
    return (
      <p className={communs.erreur}>
        Bloc MicroPython mal déclaré ({String(id)}) : signaler le problème sur le dépôt du site.
      </p>
    );
  }
  const bibliotheques = dependancesPour(noms, index, baseBibliotheques);
  const vittascience = noms.length === 0 && lienVoulu;
  return (
    <div
      className={children ? communs.exempleAvecCode : communs.essayer}
      data-simuler={simulation ? id : undefined}
    >
      <BrowserOnly
        fallback={
          <Secours
            id={id}
            code={code}
            fichiers={liste}
            vittascience={vittascience}
            exemple={exemple}
            projet={projet}
          >
            {children}
          </Secours>
        }
      >
        {() => (
          <ControlesOuRenvoi
            id={id}
            code={code}
            fichiers={liste}
            dependances={bibliotheques}
            confirmation={confirmation || undefined}
            vittascience={vittascience}
            exemple={exemple || undefined}
            projet={projet}
            simulation={simulation}
            urls={urls}
          >
            {children}
          </ControlesOuRenvoi>
        )}
      </BrowserOnly>
    </div>
  );
}
