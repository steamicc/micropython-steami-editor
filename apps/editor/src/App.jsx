import { Suspense, lazy, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Bandeau } from './disposition/Bandeau.jsx';
import { Disposition } from './disposition/Disposition.jsx';
import { Messages } from './disposition/Messages.jsx';
import { premierMessage } from './disposition/messages.mjs';
import { useMessagesProjet } from './disposition/useMessagesProjet.js';
import { PanneauBas } from './disposition/PanneauBas.jsx';
import { PanneauGauche } from './disposition/PanneauGauche.jsx';
import { useFocusDemande, useMiseEnPage } from './disposition/useMiseEnPage.js';
import { usePresentation } from './disposition/usePresentation.js';
import { ActionsProjet } from './projet/ActionsProjet.jsx';
import { InfoBulle } from './interface/InfoBulle.jsx';
import { ouvrirDeroulant } from './interface/Deroulant.jsx';
import { BoutonsCarte } from './carte/BoutonsCarte.jsx';
import { Console } from './carte/Console.jsx';
import { Encart } from './carte/Encart.jsx';
import { MessagesCarte } from './carte/MessagesCarte.jsx';
import { Aide, ID_CARTE, PastilleCarte } from './carte/PanneauCarte.jsx';
import { SectionCarte } from './carte/SectionCarte.jsx';
import {
  aFinirAvantDeFermer,
  avertissementFirmware,
  etatBoutons,
  etatSaisie,
  programmeTourne,
  statutBandeau,
} from './carte/situation.mjs';
import { projetDepuisCarte } from './carte/fichiersCarte.mjs';
import { repriseEnvoi } from './carte/envoi.mjs';
import { lireArchiveCarte } from './carte/sauvegarde.mjs';
import { URLS, useCarte } from './carte/useCarte.js';
import { DialoguesFichiers } from './code/DialoguesFichiers.jsx';
import { Editeur } from './code/Editeur.jsx';
import { creerLigneCurseur } from './code/ligneCurseur.mjs';
import { ID_VOLET_CODE, Onglets, idOnglet } from './code/Onglets.jsx';
import { PanneauFichiers } from './code/PanneauFichiers.jsx';
import { DUREE_DEFAUT } from '@steamicc/board-connection/courbes-trace';
import { ECHANTILLONS_DEFAUT, FREQUENCE_DEFAUT } from './analyseur/script.mjs';
import { Apercu } from './exemples/Apercu.jsx';
import { avisCopie, projetApercu, refusEssai } from './exemples/apercu.mjs';
import { PanneauExemples } from './exemples/PanneauExemples.jsx';
import { useExemples } from './exemples/useExemples.js';
import { useErreur } from './erreurs/useErreur.js';
import { useOuverture } from './partage/useOuverture.js';
import { FICHIER_PRINCIPAL, estPython } from './projet/projet.mjs';
import { creerAdresse } from './adresse.mjs';
import { creerChangement } from './projet/changement.mjs';
import { useProjet } from './projet/useProjet.js';
import { Preparer, peutQuitterPreparer, usePreparationEnCours } from './preparer/Preparer.jsx';
import { MessageInsertion } from './reference/MessageInsertion.jsx';
import { PanneauReference } from './reference/PanneauReference.jsx';
import { useReference } from './reference/useReference.js';
import { ChoixCible } from './simulateur/ChoixCible.jsx';
import { etatIsolation } from './simulateur/isolation.mjs';
import { MessagesSimulateur } from './simulateur/MessagesSimulateur.jsx';
import { PanneauSimulateur } from './simulateur/PanneauSimulateur.jsx';
import { donneesComptees } from './simulateur/reseau.mjs';
import { useApresOuverture } from './simulateur/useApresOuverture.js';
import { useCapteursUtilises } from './simulateur/useCapteursUtilises.js';
import { useCible } from './simulateur/useCible.js';
import { useMiroir } from './simulateur/useMiroir.js';
import { useSimulateur } from './simulateur/useSimulateur.js';
import { telechargerOctets } from '@steamicc/board-connection/telechargement';
import { useSuiviDuPas } from './analyseur/suiviDuPas.js';
import { TEXTES } from './textes/fr.mjs';

// Views and secondary tabs loaded on demand, so the initial bundle stays lean.
const Analyseur = lazy(() =>
  import('./analyseur/Analyseur.jsx').then((m) => ({ default: m.Analyseur })),
);
const OngletAnalyseur = lazy(() =>
  import('./analyseur/OngletAnalyseur.jsx').then((m) => ({ default: m.OngletAnalyseur })),
);
const Courbes = lazy(() => import('./courbes/Courbes.jsx').then((m) => ({ default: m.Courbes })));
const ModulesJacdac = lazy(() =>
  import('./carte/ModulesJacdac.jsx').then((m) => ({ default: m.ModulesJacdac })),
);

// The messages under the header.
const SELECTEUR_MESSAGES = '.avis, .alerte, .lecture-seule, .conseil';

// Its own component: a batch of exchanges or a cursor move renders this tab only, not the application.
function AnalyseurDe({ simulateur, curseurStore, barre, ...proprietes }) {
  const echanges = useSyncExternalStore(simulateur.abonnerEchanges, () => simulateur.echanges);
  const curseur = useSyncExternalStore(curseurStore.abonner, curseurStore.lire);
  // Read only while they show: their batches draw nothing in the other views.
  const vue = proprietes.cible === 'simulateur' ? proprietes.vue : null;
  const messages = useSyncExternalStore(simulateur.abonnerMessages, () =>
    vue === 'serie' ? simulateur.messages : null,
  );
  const jacdac = useSyncExternalStore(simulateur.abonnerEchangesJacdac, () =>
    vue === 'jacdac' ? simulateur.echangesJacdac : null,
  );
  const spi = useSyncExternalStore(simulateur.abonnerEchangesSpi, () =>
    vue === 'spi' ? simulateur.echangesSpi : null,
  );
  return (
    <Suspense fallback={null}>
      <OngletAnalyseur
        {...proprietes}
        barre={{ ...barre, curseur }}
        {...{ echanges, messages, jacdac, spi }}
        lancement={simulateur.lancement}
        // The simulator tells a change of its settings to the application, which renders this.
        fil={simulateur.reglage('filP14P15')}
        onFil={(valeur) => simulateur.regler('filP14P15', valeur)}
      />
    </Suspense>
  );
}

export function App() {
  const [adresse] = useState(() => creerAdresse({ peutQuitterPreparer }));
  // « Préparer les cartes » is a view of its own.
  const vue = useSyncExternalStore(adresse.abonner, adresse.vue);
  // The project lives above the views: back from #preparer, the student finds
  // the one left (a share link is not opened again), and the messages about it
  // already closed stay closed. A tab opened on #preparer opens it (and takes
  // its lock) only when it first shows the editor.
  const [editeurVu, setEditeurVu] = useState(vue === 'editeur');
  if (vue === 'editeur' && !editeurVu) setEditeurVu(true);
  const etatProjet = useProjet(adresse, editeurVu);
  const [vus, setVus] = useState({ lien: false, info: null });
  // Where « Essayer » runs the program (useCible.js), null before the
  // editor first shows. Above the views too: a choice holds until the next connection.
  const [visee, setVisee] = useState(null);
  return vue === 'preparer' ? (
    <Preparer />
  ) : (
    <VueEditeur
      adresse={adresse}
      etatProjet={etatProjet}
      vus={vus}
      onVus={setVus}
      visee={visee}
      onVisee={setVisee}
    />
  );
}

function VueEditeur({ adresse, etatProjet, vus, onVus, visee, onVisee }) {
  // The example of the address (?exemple=), shown with its tab; the address is
  // cleaned at once.
  const [demande] = useState(() => adresse.exemple());
  const presentation = usePresentation();
  const miseEnPage = useMiseEnPage({
    ongletGauche: demande?.id ? 'exemples' : null,
    presentation: presentation.actif,
  });
  const { prefs, places, visibles, agrandi } = miseEnPage;
  const vueApercu = useRef(null);
  useEffect(() => {
    adresse.retirerExemple();
  }, [adresse]);
  // The project comes from App, above the layout (a hidden panel is unmounted)
  // and above the views (#preparer unmounts this one).
  const {
    projet,
    lectureSeule,
    etatEnregistrement,
    modifierFichier,
    ajouterFichier,
    renommerFichier,
    supprimerFichier,
    renommerProjet,
    recharger,
    garderCopie,
    erreurLien,
    ignoresLien,
    info,
    ouvrirProjet,
    creerEtOuvrir,
    listerProjets,
    supprimerProjet,
  } = etatProjet;
  // So does the board: its link, the run and the output of the console.
  const liaison = useCarte();
  // The duration and the pause of the curves outlive their tab.
  const [dureeCourbes, setDureeCourbes] = useState(DUREE_DEFAUT);
  const [pausesCourbes, setPausesCourbes] = useState({ simulateur: null, carte: null });
  // So do the settings of the logic analyser (its captures are in useCarte and in
  // useSimulateur). In the simulator, where only the buttons are observed: 2 s from a press.
  const [reglagesAnalyseur, setReglagesAnalyseur] = useState({
    carte: {
      broches: ['P1'],
      frequence: FREQUENCE_DEFAUT,
      echantillons: ECHANTILLONS_DEFAUT,
      declenchement: null,
    },
    simulateur: {
      broches: ['P5'],
      frequence: 1000,
      echantillons: 2000,
      declenchement: { broche: 'P5', niveau: 0 },
    },
  });
  // And the view of its tab.
  const [vueAnalyseur, setVueAnalyseur] = useState('echanges');
  // The exchange chosen in each of them.
  const [choixAnalyseur] = useState(() => new Map());
  // The line of the cursor in main.py (external store so moving the cursor does
  // not re-render VueEditeur), and the line that is observed: { projet, cible
  // (where it is), depart (its number then), ligne (now) }.
  const [curseurStore] = useState(() => creerLigneCurseur(1));
  const [observee, setObservee] = useState(null);
  // The last step by step asked for: { projet, source (main.py then), change (it has changed
  // since), clos (its end is not to be shown any more) }.
  const [lancePas, setLancePas] = useState(null);
  // And the Exemples tab: its search, its open groups, the example shown.
  const exemples = useExemples(visibles.gauche && prefs.ongletGauche === 'exemples', demande);
  const { apercu } = exemples;
  // The example shown, as « Essayer » runs it; null without its files.
  const exempleVu = useMemo(
    () => (apercu?.fichiers ? projetApercu(apercu.exemple, apercu.fichiers) : null),
    [apercu?.exemple, apercu?.fichiers],
  );
  const { navigateur, webusb, etatSession, arretPossible, arretEnCours } = liaison;
  // The simulated board, with an output of its own.
  const isolation = etatIsolation();
  const simulation = useSimulateur(isolation);
  const { simulateur } = simulation;
  const { connectee } = liaison.etatCarte;
  // simule: where the program runs, and whose output shows (sortieVue, below).
  const { cible, viser } = useCible({
    visee,
    onVisee,
    possibles: { simulateur: isolation === 'ok', carte: webusb },
    connectee,
  });
  const simule = cible === 'simulateur';
  // The real modules are those of the board: the simulator has its own, beside its board.
  const ongletsBas = miseEnPage.ongletsBas.filter((onglet) => !simule || onglet !== 'modules');
  const ongletBas = ongletsBas.includes(miseEnPage.ongletBas) ? miseEnPage.ongletBas : 'console';
  // Nothing of the engine before the editor is there. The mirror asks for it at once.
  const apresOuverture = useApresOuverture(Boolean(etatProjet.projet));
  useEffect(() => {
    if (apresOuverture && simule && !donneesComptees()) simulateur.preparer();
  }, [apresOuverture, simule, simulateur]);
  // While presenting, the simulator runs what the board runs too (miroir.mjs).
  const miroir = useMiroir(simulateur, {
    presentation: presentation.actif,
    cible,
    connectee,
    isolation,
    ouverte: apresOuverture,
  });
  const programmeLu = useCapteursUtilises(exempleVu ?? etatProjet.projet ?? {}, apresOuverture);
  const [autresCapteurs, setAutresCapteurs] = useState(false);
  const [ongletReglages, setOngletReglages] = useState(null);
  // A board being prepared (#preparer left during its bilan, confirmed): the
  // board actions of the editor wait for its end.
  const preparation = usePreparationEnCours();
  const etatCarte = preparation ? { ...liaison.etatCarte, occupee: true } : liaison.etatCarte;
  const avecSimulateur = navigateur === 'absent' && isolation === 'ok';
  const absent = webusb
    ? null
    : TEXTES.carteInaccessible[avecSimulateur ? 'absentSimulateur' : navigateur];
  const boutons = etatBoutons({ webusb, etatCarte, etatSession, arretPossible, arretEnCours });
  const statut = statutBandeau(etatCarte, etatSession);
  const programme = programmeTourne(etatSession);
  const saisie = etatSaisie({ etatCarte, etatSession }, boutons);
  // The actions of the board, that the simulator follows in the mirror.
  const surCarte = miroir.suivre(liaison, { attendReponse: saisie === 'entree' });
  // The output that shows, with its console, its curves and its error.
  const sortieVue = simule
    ? {
        simulee: true,
        traceback: simulateur.traceback,
        traceConsole: simulateur.traceConsole,
        lancement: simulateur.lancement,
        enErreur: simulateur.fin === 'erreur' || Boolean(simulateur.traceConsole),
        enCours: simulateur.etat === 'execution',
        generation: simulation.generation,
        sortie: simulation.sortie,
        courbes: simulation.courbes,
        onEffacer: simulateur.effacer,
        saisie: simulateur.saisie && simulation.saisie,
      }
    : {
        simulee: false,
        traceback: etatSession.traceback,
        traceConsole: etatSession.traceConsole,
        lancement: etatSession.lancement,
        enErreur: Boolean(etatSession.traceback || etatSession.traceConsole),
        enCours: programme,
        generation: liaison.generation,
        sortie: liaison.sortie,
        courbes: liaison.courbes,
        onEffacer: liaison.effacerConsole,
        saisie: { etat: saisie, ...surCarte.saisie },
      };
  // A short message under the header (link copied, entries ignored...).
  const [avis, setAvis] = useState(null);
  // Every change of project goes through it: the work is not lost.
  const [changement] = useState(() =>
    creerChangement({ ouvrirProjet, creerEtOuvrir, dire: setAvis }),
  );
  // False once #preparer has taken the place of this view.
  const montee = useRef(false);
  useEffect(() => {
    montee.current = true;
    return () => {
      montee.current = false;
    };
  }, []);
  // What « Insérer » says, above the code (MessageInsertion.jsx). Meanwhile the message
  // under the header is hidden but keeps its room: nothing moves.
  const [insertion, setInsertion] = useState(null);
  // The file shown is kept here too: hiding a panel must not change it.
  const [fichierChoisi, setFichierChoisi] = useState(FICHIER_PRINCIPAL);
  const [renommage, setRenommage] = useState(null);
  // The dialog of the Fichiers tab: see DialoguesFichiers.
  const [dialogue, setDialogue] = useState(null);
  // The question goes with the file or the board: the next board could be another
  // one, with a file of that name too.
  if (
    (dialogue?.type === 'suppressionCarte' &&
      !etatSession.flash?.liste.some((f) => f.nom === dialogue.nom)) ||
    (dialogue?.type === 'restaurationCarte' &&
      (!etatCarte.connectee || surCarte.numeroSerie !== dialogue.numeroSerie))
  ) {
    setDialogue(null);
    // The title of the section takes the focus first; its panel may be hidden.
    miseEnPage.donnerFocus('perdu');
  }
  const editeur = useRef(null);
  // Nothing typed would be saved when the project is read-only or in conflict.
  const figee = lectureSeule || etatEnregistrement === 'conflit';
  const noms = projet ? projet.fichiers.map((f) => f.nom) : [];
  const nomActif = noms.includes(fichierChoisi) ? fichierChoisi : FICHIER_PRINCIPAL;
  const fichierActif = projet?.fichiers.find((f) => f.nom === nomActif);
  // The Référence tab: the state of its list, and what « Insérer » does.
  const codeVu = `${projet?.id}/${nomActif}/${figee}/${Boolean(apercu)}`;
  const raisons = TEXTES.referenceRaisons;
  const reference = useReference({
    visible: visibles.gauche && prefs.ongletGauche === 'reference',
    editeur,
    raison: !fichierActif
      ? raisons.chargement
      : figee
        ? raisons.lecture
        : apercu
          ? raisons.apercu
          : estPython(nomActif)
            ? null
            : raisons.python(nomActif),
    cle: codeVu,
    onAvis: setInsertion,
    // As for an example chosen: what it changed, or why it did not, shows.
    onRepondu: miseEnPage.degagerCode,
  });
  // What it says of an insertion is for this code, until it changes.
  if (insertion && insertion.insertion !== codeVu) setInsertion(null);
  // The Python error explained above the output, and its line in what is on screen.
  const { simulee, traceback, lancement } = sortieVue;
  const {
    erreur: erreurAffichee,
    vu: vuErreur,
    ligne: ligneErreur,
    voirLigne: marquerLigne,
  } = useErreur(sortieVue, [exempleVu, projet]);
  const dansLExemple = vuErreur !== null && vuErreur === exempleVu;
  // A Python error is explained in the console only: when one comes while
  // another tab is shown, show the console, kept like a click on its tab.
  // Adjusted during the render that sees the error come.
  // Not for an error already there when the target changes.
  const erreurPresente = sortieVue.enErreur;
  const [erreurConnue, setErreurConnue] = useState({ cible, presente: erreurPresente });
  if (erreurConnue.cible !== cible || erreurConnue.presente !== erreurPresente) {
    setErreurConnue({ cible, presente: erreurPresente });
    if (erreurConnue.cible === cible && erreurPresente) miseEnPage.montrerConsole();
  }
  // When a program waits for input() while the bottom panel is closed, reveal the console
  // without tearing away an already visible tab (such as the simulator on a narrow window).
  const entreeAttendue = sortieVue.saisie?.etat === 'entree';
  const [entreeConnue, setEntreeConnue] = useState({ cible, attendue: entreeAttendue });
  if (entreeConnue.cible !== cible || entreeConnue.attendue !== entreeAttendue) {
    setEntreeConnue({ cible, attendue: entreeAttendue });
    if (entreeConnue.cible === cible && entreeAttendue) miseEnPage.montrerEntree();
  }
  const messagesProjet = useMessagesProjet({
    lectureSeule,
    etatEnregistrement,
    idProjet: projet?.id,
  });

  // The message of an unreadable link, or of the files a link brought and the
  // editor left out, shows until it is closed or replaced.
  const lienVu = vus.lien;
  const setLienVu = (lien) => onVus((v) => ({ ...v, lien }));
  const avisLien = useMemo(() => {
    if (erreurLien) return { texte: `${erreurLien} ${TEXTES.lienSuite}`, erreur: true };
    if (ignoresLien.length) return { texte: TEXTES.lienIgnores(ignoresLien), persistant: true };
    return null;
  }, [erreurLien, ignoresLien]);
  // What the controller says about the project it opened (a copy recovered...).
  const infoVue = vus.info;
  const setInfoVue = (info) => onVus((v) => ({ ...v, info }));
  const avisInfo = useMemo(() => {
    if (!info) return null;
    const texte = {
      projetTropGros: () => TEXTES.infoProjetTropGros(info.nom),
      copieIgnoree: () => TEXTES.infoCopieIgnoree,
      copieRecuperee: () => TEXTES.infoCopieRecuperee(info.nom),
    }[info.type]?.();
    return texte ? { texte, persistant: true } : null;
  }, [info]);
  const ouverture = useOuverture({
    adresse,
    pret: Boolean(projet),
    changement,
    onAvis: setAvis,
  });
  const avisOuverture = ouverture.avis && {
    ...ouverture.avis,
    action: ouverture.reessayer && {
      libelle: TEXTES.reessayer,
      executer: () => fermerMessage(ouverture.reessayer),
    },
  };
  // It names the Exemples tab: the way to it when its panel is hidden.
  const avisIntrouvable = {
    texte: TEXTES.exempleAdresse,
    erreur: true,
    action: visibles.gauche
      ? null
      : {
          libelle: TEXTES.afficherExemples,
          executer() {
            fermerMessage(exemples.onIntrouvableVu);
            miseEnPage.montrer('gauche', { onglet: 'exemples' });
          },
        },
  };
  // A single message: the others wait until it is closed.
  const message = premierMessage({
    ...messagesProjet,
    avis: avis && { avis, fermer: () => setAvis(null) },
    ouverture: avisOuverture && { avis: avisOuverture, fermer: ouverture.fermer },
    info: avisInfo && infoVue !== info && { avis: avisInfo, fermer: () => setInfoVue(info) },
    lien: avisLien && !lienVu && { avis: avisLien, fermer: () => setLienVu(true) },
    exemple: exemples.introuvable && { avis: avisIntrouvable, fermer: exemples.onIntrouvableVu },
  });
  // A new one under the header takes the place of what « Insérer » said.
  const enTete = message && (message.avis?.texte ?? message.cle);
  const [enTeteVu, setEnTeteVu] = useState(null);
  if (enTete !== enTeteVu) {
    setEnTeteVu(enTete);
    if (enTete) setInsertion(null);
  }

  // Changing project disables the buttons for a moment, and the browser drops
  // the focus on <body>, outside the container that listens to the shortcuts:
  // take it back once the new project is shown.
  const idProjet = projet?.id;
  // Another project comes on screen (New, Open, a link...), not the first one of the
  // page: it takes the place of the preview, and of a panel over the code.
  const [idVu, setIdVu] = useState(null);
  if (idProjet && idProjet !== idVu) {
    setIdVu(idProjet);
    if (idVu !== null) {
      exemples.fermer();
      miseEnPage.fermerDessus('editeur');
    }
  }
  const { reprendreFocus } = miseEnPage;
  // « Annuler » goes away when the shared project opens.
  useEffect(() => {
    if (ouverture.phase === 'ouverture') reprendreFocus();
  }, [ouverture.phase, reprendreFocus]);
  useEffect(() => {
    if (!idProjet) return undefined;
    reprendreFocus();
    const image = requestAnimationFrame(reprendreFocus);
    return () => cancelAnimationFrame(image);
  }, [idProjet, reprendreFocus]);

  // From the help on a name of the code.
  function voirReference(cible) {
    reference.ouvrir(cible);
    miseEnPage.montrer('gauche', { onglet: 'reference', focus: false });
  }

  // A message closed from its button takes the focus with it: give it back to
  // the container that listens to the shortcuts. A message that closes by
  // itself leaves the focus where it is (the code being typed).
  function fermerMessage(fermer) {
    const dansMessage = document.activeElement?.closest(SELECTEUR_MESSAGES);
    fermer();
    if (dansMessage) miseEnPage.racine.current?.focus();
  }

  // The controller ignores a change when the project is frozen meanwhile (a
  // conflict found while a dialog was open): say so rather than close silently.
  function siModifiable() {
    if (figee) throw new Error(TEXTES.projetFige);
  }

  function ajouter(nom, contenu) {
    siModifiable();
    // Not taken (the project is still loading): do not select a tab that is not there.
    if (!ajouterFichier(nom, contenu)) throw new Error(TEXTES.fichierNonAjoute);
    voirFichier(nom);
  }

  // A file of the project takes the place of the preview, and of the panel it was
  // chosen in when that one is over the code.
  function voirFichier(nom) {
    setFichierChoisi(nom);
    exemples.fermer();
    miseEnPage.fermerDessus('editeur');
  }

  function voirExemple(id) {
    exemples.liste.onChoisir(id);
    miseEnPage.fermerDessus('apercu');
  }

  // From the preview of another one: the button goes with it, the focus stays in the preview.
  function voirVersion(id) {
    exemples.liste.onChoisir(id);
    miseEnPage.rendreFocus('apercu');
  }

  function renommer(ancien, nouveau) {
    siModifiable();
    renommerFichier(ancien, nouveau);
    if (ancien === nomActif) {
      setFichierChoisi(nouveau);
      setRenommage({ de: ancien, vers: nouveau });
    }
  }

  function supprimer(nom) {
    siModifiable();
    supprimerFichier(nom);
    // A name that is gone must not come back on screen if a file takes it again.
    if (nom === fichierChoisi) setFichierChoisi(FICHIER_PRINCIPAL);
  }

  // A dialog that closes leaves the focus on <body>, out of the container that
  // listens to the shortcuts: give it back once the new screen is drawn. It goes to
  // the project: the preview makes way for it.
  function rendreFocus(cible) {
    exemples.fermer();
    miseEnPage.rendreFocus(cible);
  }

  // Added or renamed: the focus goes to the code. Deleted: to the active tab, as the
  // button is gone. Otherwise it is back on the button, unless its panel folded
  // meanwhile.
  function fermerDialogue(reussi) {
    const type = dialogue?.type;
    setDialogue(null);
    if (reussi !== true || type === 'suppressionCarte' || type === 'restaurationCarte') {
      miseEnPage.donnerFocus('perdu');
    } else rendreFocus(type === 'suppression' ? 'onglet' : 'editeur');
  }

  function voirLigne(cible) {
    marquerLigne();
    if (dansLExemple) {
      miseEnPage.rendreFocus('apercu');
      return;
    }
    setFichierChoisi(cible.fichier);
    rendreFocus('editeur');
  }

  useFocusDemande(miseEnPage, {
    editeur: () => editeur.current?.focus(),
    apercu: () => vueApercu.current?.focus(),
    onglet: () => document.getElementById(idOnglet(nomActif))?.focus(),
  });

  // The example goes in a new project; the one left can be opened again.
  function ouvrirExemple({ nom, fichiers }) {
    const quitte = projet.id;
    const revenir = (id) =>
      changement.ouvrir(id, {
        apres() {
          setAvis(null);
          miseEnPage.choisirGauche('exemples');
          // The button of the notice goes away with it.
          miseEnPage.donnerFocus('perdu');
        },
      });
    changement.creer(
      { nom, fichiers },
      {
        async apres() {
          setFichierChoisi(FICHIER_PRINCIPAL);
          miseEnPage.choisirGauche('fichiers');
          const projets = await listerProjets().catch(() => []);
          setAvis(avisCopie({ quitte, projets, revenir }));
        },
      },
    );
  }

  // The files of the board. Reading gives null when it did not end: the reason
  // is under the code.
  async function ouvrirDeLaCarte(nom) {
    const octets = await liaison.fichiers.lire(nom);
    // Left meanwhile: the project must not change behind the student's back.
    if (!octets || !montee.current) return;
    let nouveau;
    try {
      nouveau = projetDepuisCarte(nom, octets);
    } catch (e) {
      setAvis({ texte: e.message, erreur: true });
      return;
    }
    changement.creer(nouveau, {
      apres() {
        setFichierChoisi(nom);
        miseEnPage.fermerDessus('editeur');
      },
    });
  }

  async function telechargerDeLaCarte(nom) {
    const octets = await liaison.fichiers.lire(nom);
    if (!octets) return;
    telechargerOctets({ nom, octets, type: 'application/octet-stream' });
    setAvis({ texte: TEXTES.carteTelechargement(nom) });
  }

  async function choisirRestauration(fichier) {
    const serieChoisie = surCarte.numeroSerieActuel();
    if (!serieChoisie) {
      setAvis({ texte: TEXTES.actionPerdue, erreur: true });
      return;
    }
    try {
      const lu = lireArchiveCarte(new Uint8Array(await fichier.arrayBuffer()));
      // Check live board identity again after async file reading: another board
      // may have been plugged in meanwhile.
      if (surCarte.numeroSerieActuel() !== serieChoisie) {
        setAvis({ texte: TEXTES.actionPerdue, erreur: true });
        return;
      }
      setDialogue({ type: 'restaurationCarte', numeroSerie: serieChoisie, ...lu });
    } catch (e) {
      setAvis({
        texte: e instanceof Error ? e.message : TEXTES.fichierIllisible,
        erreur: true,
      });
    }
  }

  async function toutTelecharger() {
    const lu = await liaison.fichiers.toutLire();
    if (!lu) return;
    const phrases = [];
    if (lu.zip) {
      const nom = TEXTES.nomCopieCarte;
      telechargerOctets({ nom, octets: lu.zip, type: 'application/zip' });
      phrases.push(TEXTES.carteTelechargement(nom));
    } else if (!lu.ignores.length) phrases.push(TEXTES.copieVide);
    if (lu.horsLimites) phrases.push(TEXTES.copieHorsLimites);
    if (lu.ignores.length) phrases.push(TEXTES.copieIgnores(lu.ignores));
    setAvis({
      texte: phrases.join(' '),
      erreur: Boolean(lu.horsLimites),
      persistant: lu.ignores.length > 0 || Boolean(lu.horsLimites),
    });
  }

  // What the step by step shows is about main.py as it was launched: a change of it is not
  // undone.
  const principal = projet?.fichiers.find((f) => f.nom === FICHIER_PRINCIPAL)?.contenu;
  const pasIci = Boolean(lancePas) && lancePas.projet === projet?.id;
  if (pasIci && !lancePas.change && principal !== lancePas.source) {
    setLancePas((l) => ({ ...l, change: true }));
  }
  // Its end is shown until such a change, another project or the board.
  const pasVisible = simule && pasIci && !lancePas.change;
  if (lancePas && !lancePas.clos && simulateur.bilan && !pasVisible) {
    setLancePas((l) => ({ ...l, clos: true }));
  }

  // ligne: the one to observe, which gets the mark; without it, the mark goes.
  const marquer = (aLancer, ligne, cible) =>
    setObservee(ligne && { projet: aLancer.id, cible, depart: ligne, ligne });
  // bus: the one observed, that of the view of the analyser.
  function essayerSurCarte(aLancer, ligne = null, bus) {
    if (simule) viser('carte');
    // Observing, the exchanges stay on screen.
    if (ligne === null) miseEnPage.lancer('carte');
    // A run that is refused keeps the mark, with its exchanges.
    surCarte.essayerProjet(aLancer, ligne, () => marquer(aLancer, ligne, 'carte'), bus);
  }

  // The last one run in the simulator, { aLancer, pas }, for « Réessayer ».
  const simuleEnDernier = useRef(null);
  // pas: step by step, the exchanges stay on screen as when observing.
  function essayerDansSimulateur(aLancer, ligne = null, { pas = false } = {}) {
    simuleEnDernier.current = { aLancer, pas };
    marquer(aLancer, ligne, 'simulateur');
    if (ligne === null && !pas) miseEnPage.lancer('simulateur');
    liaison.oublierMessages();
    if (!pas) {
      setLancePas(null);
      simulateur.executer(aLancer, { observer: ligne });
      return;
    }
    const source = aLancer.fichiers.find((f) => f.nom === FICHIER_PRINCIPAL)?.contenu ?? '';
    setLancePas({ projet: aLancer.id, source, change: false });
    simulateur.lancerPas(aLancer);
  }
  // A refusal is about the program as it was: it goes away with a change.
  const { pas } = simulateur;
  const pasVu = pas?.refus && !(pasIci && !lancePas.change) ? null : pas;
  // Above the tab, where an order given stays while another one shows.
  const suiviDuPas = useSuiviDuPas(pasVu, {
    onContinuer: simulateur.continuer,
    onPause: simulateur.mettreEnPause,
  });
  const prochaine =
    simule &&
    pas &&
    !pas.refus &&
    pas.ligne !== null &&
    pasIci &&
    !lancePas.change &&
    simulateur.lancement?.projet === projet.id
      ? pas
      : null;

  // The mark is that of the project on screen.
  const marque = observee && observee.projet === projet?.id ? observee : null;
  const marquee = marque && marque.ligne;

  // Where Essayer and Arrêter act.
  const actions = simule
    ? {
        absent: null,
        essayer: true,
        arreter: simulateur.arretPossible,
        titre: TEXTES.essayerSimulateurTitre,
        onEssayer: () => essayerDansSimulateur(projet),
        onArreter: simulateur.arreter,
      }
    : {
        absent,
        essayer: boutons.essayer,
        // The run of the mirror may go on after the board, even unplugged.
        arreter: boutons.arreter || miroir.arretPossible,
        onEssayer: () => essayerSurCarte(projet),
        onArreter: surCarte.arreter,
      };

  // What the logic analyser observes.
  const analyseurVu = simule
    ? {
        simule: true,
        analyseur: { ...simulateur.analyse, capturer: simulateur.capturer },
        onAnnuler: simulateur.annulerCapture,
        possible: true,
        programme: simulateur.arretPossible,
        carteCachee: !visibles.droite,
        onMontrerSimulateur: () => miseEnPage.montrer('droite'),
      }
    : {
        analyseur: liaison.analyseur,
        onAnnuler: liaison.arretPossible ? liaison.arreter : null,
        possible: boutons.fichiers,
        programme,
      };

  // A function that the simulator does not have: the way to the board. As for the link to
  // the line: while the project of the error is on screen, even if its code has changed,
  // or its example. The board runs what is on screen, as « Essayer » does.
  const aEssayer = [
    exempleVu && !refusEssai(apercu.exemple, 'carte') ? exempleVu : null,
    projet,
  ].find((p) => p && p.id === lancement?.projet);
  const actionRelancer =
    erreurAffichee?.fichierModifie && !dansLExemple && projet && projet.id === lancement?.projet
      ? simulee
        ? {
            libelle: TEXTES.erreurRelancer,
            executer() {
              essayerDansSimulateur(projet);
              miseEnPage.donnerFocus('perdu');
            },
          }
        : lancement?.enMemoire
          ? boutons.essayer && {
              libelle: TEXTES.erreurRelancer,
              executer() {
                essayerSurCarte(projet);
                miseEnPage.donnerFocus('perdu');
              },
            }
          : boutons.envoyer && {
              libelle: TEXTES.erreurRelancer,
              executer() {
                surCarte.envoyerProjet(projet);
                miseEnPage.donnerFocus('perdu');
              },
            }
      : null;
  const erreurConsole = erreurAffichee?.nonSimule
    ? {
        ...erreurAffichee,
        conseil: `${erreurAffichee.conseil} ${
          absent ?? (connectee ? '' : TEXTES.simulateurNonSimule.brancher)
        }`.trim(),
        action:
          absent || !aEssayer
            ? null
            : {
                libelle: TEXTES.essayerSurCarte,
                executer() {
                  essayerSurCarte(aEssayer);
                  // The button goes with the message.
                  miseEnPage.donnerFocus('perdu');
                },
              },
      }
    : actionRelancer
      ? { ...erreurAffichee, action: actionRelancer }
      : erreurAffichee;

  const messagesSimulateur = simulee && (
    <MessagesSimulateur
      simulateur={simulateur}
      onReessayer={() => {
        const { aLancer, pas: enPas } = simuleEnDernier.current ?? { aLancer: projet };
        essayerDansSimulateur(aLancer.id === projet?.id ? projet : aLancer, null, { pas: enPas });
        miseEnPage.donnerFocus('perdu');
      }}
    />
  );

  const panneauSimulateur = (enBas) => (
    <PanneauSimulateur
      simulateur={simulateur}
      miroir={miroir.vue({ carteTourne: programme })}
      arret={miroir.erreurSeule({
        carteEnErreur: Boolean(etatSession.traceback || etatSession.traceConsole),
        sortie: simulation.sortie,
      })}
      enBas={enBas}
      avecPhoto={apresOuverture}
      programme={programmeLu}
      ouvert={autresCapteurs}
      onOuvrir={setAutresCapteurs}
      cle={(exempleVu ?? etatProjet.projet)?.id}
      choix={ongletReglages}
      onChoisir={setOngletReglages}
    />
  );

  const choixCible = (
    <ChoixCible
      cible={cible}
      raisons={{
        simulateur: isolation === 'ok' ? null : TEXTES.simulateurIsolation[isolation],
        carte: absent,
      }}
      onChoisir={(nouvelle) => {
        viser(nouvelle);
        miseEnPage.choisirCible(nouvelle);
      }}
      onRefuser={(texte) => setAvis({ texte })}
    />
  );
  // Where the example shown runs; in mirror, the board first.
  const exempleSimule =
    simulateur.etat === 'execution' &&
    !simulateur.enCommande &&
    simulateur.lancement?.projet === exempleVu?.id;
  const exempleSurCarte = programme && etatSession.lancement?.projet === exempleVu?.id;
  const exempleTourne =
    exempleVu &&
    (miroir.actif
      ? (exempleSurCarte && 'carte') || (exempleSimule && 'simulateur')
      : (exempleSimule && 'simulateur') || (exempleSurCarte && 'carte'));

  const reprise = boutons.envoyer
    ? repriseEnvoi(etatSession.envoiInterrompu, {
        projet,
        numeroSerie: surCarte.numeroSerie,
        connectee: etatCarte.connectee,
      })
    : null;

  const messagesCarte = (premier = null) => (
    <MessagesCarte
      etatCarte={etatCarte}
      etatSession={etatSession}
      choisirCarte={simule}
      repriseEnvoi={reprise}
      onReprendreEnvoi={projet ? () => surCarte.envoyerProjet(projet) : null}
      onIgnorerReprise={surCarte.ignorerReprise}
      onMontrer={{
        fichiers:
          visibles.gauche && prefs.ongletGauche === 'fichiers'
            ? null
            : () => miseEnPage.montrer('gauche', { onglet: 'fichiers' }),
        carte: () => ouvrirDeroulant(ID_CARTE),
      }}
    >
      {premier}
      {messagesSimulateur}
    </MessagesCarte>
  );

  return (
    <div
      className="application"
      ref={miseEnPage.racine}
      tabIndex={-1}
      onKeyDown={miseEnPage.surTouche}
    >
      <Bandeau
        presentation={presentation}
        visibles={visibles}
        avecDroite={miseEnPage.avecDroite}
        onBasculer={miseEnPage.basculer}
        projet={projet}
        lectureSeule={lectureSeule}
        etatEnregistrement={etatEnregistrement}
        onRenommer={renommerProjet}
        programme={
          // The preview has its own buttons.
          fichierActif &&
          !apercu && (
            <BoutonsCarte
              absent={absent}
              boutons={boutons}
              programme={actions}
              onEnvoyer={() => surCarte.envoyerProjet(projet)}
            >
              {choixCible}
            </BoutonsCarte>
          )
        }
        carte={
          <PastilleCarte
            navigateur={navigateur}
            absent={absent}
            statut={statut}
            boutons={boutons}
            urlFirmware={URLS.firmware}
            avertissement={avertissementFirmware({ etatCarte, etatSession })}
            onConnecter={liaison.connecter}
            onDeconnecter={liaison.deconnecter}
          />
        }
        aide={<Aide />}
        actions={
          <ActionsProjet
            projet={projet}
            changement={changement}
            listerProjets={listerProjets}
            supprimerProjet={supprimerProjet}
            onAvis={setAvis}
            onAjouterDonnees={ajouter}
          />
        }
      />
      {ouverture.annonce !== null && (
        <p className="sr-seul" role="status">
          {ouverture.annonce}
        </p>
      )}
      <Messages
        message={message}
        cache={Boolean(insertion)}
        onFermer={() => fermerMessage(message.fermer)}
        conflit={{ recharger, garderCopie }}
      />
      <div className="corps">
        <Disposition
          presentation={presentation.actif}
          echelle={presentation.echelle}
          prefs={prefs}
          places={places}
          ongletBas={ongletBas}
          agrandi={agrandi}
          onFermerDessus={() => miseEnPage.fermerDessus('bascule')}
          refDessus={miseEnPage.refDessus}
          messages={messagesCarte()}
          onTailles={miseEnPage.changerTailles}
          gauche={
            <PanneauGauche
              onglet={prefs.ongletGauche}
              onChoisir={miseEnPage.choisirGauche}
              fichiers={
                <>
                  {projet && (
                    <PanneauFichiers
                      noms={noms}
                      actif={apercu ? null : nomActif}
                      lectureSeule={figee}
                      onChoisir={voirFichier}
                      onDialogue={setDialogue}
                    />
                  )}
                  {webusb && (
                    <SectionCarte
                      flash={etatSession.flash ?? null}
                      possible={boutons.fichiers}
                      programme={programme}
                      commande={etatSession.saisie === 'commande'}
                      onLire={liaison.fichiers.lister}
                      onOuvrir={ouvrirDeLaCarte}
                      onTelecharger={telechargerDeLaCarte}
                      onToutTelecharger={toutTelecharger}
                      onRestaurer={choisirRestauration}
                      onSupprimer={(nom) => setDialogue({ type: 'suppressionCarte', nom })}
                    />
                  )}
                </>
              }
              exemples={<PanneauExemples {...exemples.liste} onChoisir={voirExemple} />}
              reference={<PanneauReference {...reference.onglet} />}
            />
          }
          droite={panneauSimulateur(false)}
          centre={
            <main className="editeur" aria-label={TEXTES.editeur}>
              {/* Always there: a live region added with its text is not announced. */}
              <p className="sr-seul" role="status">
                {apercu ? TEXTES.exempleAnnonce(apercu.exemple.titre) : reference.annonce}
              </p>
              {apercu && (
                <Apercu
                  key={apercu.exemple.id}
                  {...apercu}
                  onVersion={voirVersion}
                  ref={vueApercu}
                  onFermer={() => rendreFocus('editeur')}
                  ouvrable={Boolean(projet)}
                  onOuvrir={ouvrirExemple}
                  cible={cible}
                  choix={choixCible}
                  programme={actions}
                  enCours={exempleTourne || null}
                  nomProjet={projet?.nom ?? ''}
                  onEssayer={simule ? essayerDansSimulateur : essayerSurCarte}
                  ligne={dansLExemple ? ligneErreur : null}
                  onVoirReference={voirReference}
                />
              )}
              {/* Kept under the preview: the code keeps its history and its cursor. */}
              {fichierActif && (
                <div className="editeur-projet" hidden={Boolean(apercu)}>
                  <div className="barre-code">
                    <Onglets noms={noms} actif={nomActif} onChoisir={setFichierChoisi} />
                  </div>
                  {insertion && (
                    <MessageInsertion
                      avis={insertion}
                      editeur={editeur}
                      onFermer={() => fermerMessage(() => setInsertion(null))}
                    />
                  )}
                  <div
                    role="tabpanel"
                    id={ID_VOLET_CODE}
                    aria-labelledby={idOnglet(nomActif)}
                    className="volet-code"
                  >
                    <Editeur
                      key={projet.id}
                      ref={editeur}
                      fichier={fichierActif}
                      fichiers={projet.fichiers}
                      renommage={renommage}
                      lectureSeule={figee}
                      surModification={(contenu) => {
                        modifierFichier(nomActif, contenu);
                        setInsertion(null);
                      }}
                      erreur={dansLExemple ? null : ligneErreur}
                      onVoirReference={voirReference}
                      echelle={presentation.actif ? presentation.echelle : 1}
                      observee={marquee}
                      surLigne={curseurStore.definir}
                      surObserveeDeplacee={(ligne) => setObservee((o) => ligne && { ...o, ligne })}
                      prochaine={prochaine}
                    />
                  </div>
                </div>
              )}
              {(fichierActif || apercu) &&
                messagesCarte(absent && <p className="message-carte">{absent}</p>)}
            </main>
          }
          bas={
            <PanneauBas
              onglets={ongletsBas}
              onglet={ongletBas}
              onChoisir={miseEnPage.choisirBas}
              agrandi={agrandi}
              onAgrandir={miseEnPage.agrandir}
              simulateur={panneauSimulateur(true)}
              console={
                <Console
                  key={cible}
                  generation={sortieVue.generation}
                  sortie={sortieVue.sortie}
                  traceback={traceback}
                  erreur={erreurConsole}
                  onVoir={voirLigne}
                  enCours={sortieVue.enCours}
                  onEffacer={sortieVue.onEffacer}
                  saisie={sortieVue.saisie}
                />
              }
              courbes={
                <Suspense fallback={null}>
                  <Courbes
                    key={cible}
                    courbes={sortieVue.courbes}
                    nomProjet={projet?.nom ?? ''}
                    duree={dureeCourbes}
                    onDuree={setDureeCourbes}
                    pause={pausesCourbes[cible]}
                    onPause={(pause) => setPausesCourbes((p) => ({ ...p, [cible]: pause }))}
                  />
                </Suspense>
              }
              modules={
                <Suspense fallback={null}>
                  <ModulesJacdac etatCarte={etatCarte} etatSession={etatSession} />
                </Suspense>
              }
              analyseur={
                <AnalyseurDe
                  simulateur={simulateur}
                  curseurStore={curseurStore}
                  marche={
                    (!simulateur.lancement || simulateur.probleme) && !simulateur.arretPossible
                      ? 'avant'
                      : simulateur.arretPossible
                        ? 'encours'
                        : 'fini'
                  }
                  cible={cible}
                  carteLibre={{
                    connectee: etatCarte.connectee,
                    libre: !aFinirAvantDeFermer(etatSession),
                  }}
                  vue={vueAnalyseur}
                  onVue={setVueAnalyseur}
                  choix={choixAnalyseur}
                  marque={marque}
                  observation={
                    liaison.observation?.projet === projet?.id ? liaison.observation : null
                  }
                  barre={{
                    fichiers: projet?.fichiers ?? [],
                    surPrincipal: nomActif === FICHIER_PRINCIPAL,
                    apercu: Boolean(apercu),
                    marquee,
                    possible: Boolean(projet) && actions.essayer,
                    absent: Boolean(actions.absent),
                    onObserver: (ligne, bus) =>
                      simule
                        ? essayerDansSimulateur(projet, ligne)
                        : essayerSurCarte(projet, ligne, bus),
                    onPas: simule ? () => essayerDansSimulateur(projet, null, { pas: true }) : null,
                  }}
                  pas={{
                    pas: pasVu,
                    suivi: suiviDuPas,
                    programme: lancePas && { ...lancePas, change: lancePas.change || !pasIci },
                    bilan: pasVisible && !lancePas.clos ? simulateur.bilan : null,
                    onEtape: simulateur.etape,
                    onContinuer: simulateur.continuer,
                    onPause: simulateur.mettreEnPause,
                    onArreter: simulateur.arreter,
                  }}
                  libre={
                    <Suspense fallback={null}>
                      <Analyseur
                        key={cible}
                        {...analyseurVu}
                        reglages={reglagesAnalyseur[cible]}
                        onReglages={(reglages) =>
                          setReglagesAnalyseur((tous) => ({ ...tous, [cible]: reglages }))
                        }
                        nomProjet={projet?.nom ?? ''}
                      />
                    </Suspense>
                  }
                />
              }
            />
          }
        />
      </div>
      <DialoguesFichiers
        dialogue={dialogue}
        onAjouter={ajouter}
        onRenommer={renommer}
        onSupprimer={supprimer}
        onSupprimerDeLaCarte={liaison.fichiers.supprimer}
        onRestaurerSurLaCarte={liaison.fichiers.restaurer}
        onFermer={fermerDialogue}
      />
      <Encart encart={etatSession.encart} repl={liaison.repl} onRepondre={liaison.repondre} />
      <InfoBulle />
    </div>
  );
}
