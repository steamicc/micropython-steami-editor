import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Bandeau } from './disposition/Bandeau.jsx';
import { Disposition } from './disposition/Disposition.jsx';
import { fermesApres, messageAffiche } from './disposition/messages.mjs';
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
  avertissementFirmware,
  etatBoutons,
  etatSaisie,
  programmeTourne,
  statutBandeau,
} from './carte/situation.mjs';
import { projetDepuisCarte } from './carte/fichiersCarte.mjs';
import { URLS, useCarte } from './carte/useCarte.js';
import { Avis } from './code/Avis.jsx';
import { DialoguesFichiers } from './code/DialoguesFichiers.jsx';
import { Editeur } from './code/Editeur.jsx';
import { ID_VOLET_CODE, Onglets, idOnglet } from './code/Onglets.jsx';
import { PanneauFichiers } from './code/PanneauFichiers.jsx';
import { Courbes } from './courbes/Courbes.jsx';
import { DUREE_DEFAUT } from './courbes/trace.mjs';
import { Analyseur } from './analyseur/Analyseur.jsx';
import { ECHANTILLONS_DEFAUT, FREQUENCE_DEFAUT } from './analyseur/script.mjs';
import { Apercu } from './exemples/Apercu.jsx';
import { avisCopie, projetApercu, refusEssai } from './exemples/apercu.mjs';
import { PanneauExemples } from './exemples/PanneauExemples.jsx';
import { useExemples } from './exemples/useExemples.js';
import { erreurExpliquee } from './erreurs/explications.mjs';
import { fichiersDuLien, usePrecision } from './erreurs/usePrecision.js';
import { conseilDejaVu, marquerConseilVu } from './projet/conseil.mjs';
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
import { etatMiroir, miroirActif, texteArret, vueMiroir } from './simulateur/miroir.mjs';
import { PanneauSimulateur } from './simulateur/PanneauSimulateur.jsx';
import { donneesComptees } from './simulateur/reseau.mjs';
import { useApresOuverture } from './simulateur/useApresOuverture.js';
import { useCapteursUtilises } from './simulateur/useCapteursUtilises.js';
import { useCible } from './simulateur/useCible.js';
import { useSimulateur } from './simulateur/useSimulateur.js';
import { telechargerOctets } from './telechargement.mjs';
import { TEXTES } from './textes/fr.mjs';

// The messages under the header.
const SELECTEUR_MESSAGES = '.avis, .alerte, .lecture-seule, .conseil';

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
  // While presenting, the simulator runs what the board runs too (miroir.mjs).
  const miroir = miroirActif({ presentation: presentation.actif, cible, connectee });
  const suitCarte = etatMiroir({
    actif: miroir,
    isolation,
    etatSimulateur: simulateur.etat,
    dejaCharge: simulateur.dejaCharge,
    echec: simulateur.echecChargement,
  });
  // The last run that the mirror started (simulateur.lancement), to tell it from one
  // started under the target Simulateur.
  const [lancementMiroir, setLancementMiroir] = useState(null);
  const parMiroir = lancementMiroir !== null && lancementMiroir === simulateur.lancement;
  // A simulation that nobody looks at any more. The program of the board goes on. Not
  // the connection: unplugged in mirror, one render still aims at the board before
  // going back to the simulator, which goes on.
  const regarde = simule || (presentation.actif && cible === 'carte');
  // Stopped so, the run of the mirror is no longer the program of the board: back in the
  // mirror, the panel waits for the next run (vueMiroir).
  useEffect(() => {
    if (!regarde) return undefined;
    return () => {
      simulateur.arreter();
      setLancementMiroir(null);
    };
  }, [regarde, simulateur]);
  // Aimed at the board while presenting: what the simulator runs must be what the board
  // runs, not a program started under the target Simulateur.
  const surCarteEnPresentation = presentation.actif && cible === 'carte';
  // Arrêter acts on the run of the mirror too, as long as it is aimed at the board.
  const arreteMiroir = surCarteEnPresentation && parMiroir;
  useEffect(() => {
    if (surCarteEnPresentation && !parMiroir) simulateur.arreter();
  }, [surCarteEnPresentation, parMiroir, simulateur]);
  // Nothing of it before the editor is there. The mirror asked for it: at once.
  const apresOuverture = useApresOuverture(Boolean(etatProjet.projet));
  useEffect(() => {
    if (apresOuverture && ((simule && !donneesComptees()) || miroir)) simulateur.preparer();
  }, [apresOuverture, simule, miroir, simulateur]);
  const programmeLu = useCapteursUtilises(
    (exempleVu ?? etatProjet.projet)?.fichiers,
    apresOuverture,
  );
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
        saisie: {
          etat: saisie,
          ...liaison.saisie,
          // The run of the mirror asks the same question, and nobody can answer it there.
          onEnvoyer(texte) {
            if (saisie === 'entree' && parMiroir) simulateur.repondre(texte);
            liaison.saisie.onEnvoyer(texte);
          },
        },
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
    dialogue?.type === 'suppressionCarte' &&
    !etatSession.flash?.liste.some((f) => f.nom === dialogue.nom)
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
  // The Python error explained above the output. Its line can be shown as long as
  // its project, or its example, is on screen, with the file: it may have changed since
  // the run.
  const { simulee, traceback, traceConsole, lancement } = sortieVue;
  const explicationGenerale = useMemo(
    () => erreurExpliquee({ traceback, traceConsole, lancement, simulee }),
    [traceback, traceConsole, lancement, simulee],
  );
  // A syntax error or an unknown name gets what the editor says of it, once it is known.
  const explication = usePrecision(
    explicationGenerale,
    fichiersDuLien(explicationGenerale?.lien, exempleVu, projet),
  );
  const lien = explication?.lien;
  const montreDe = (vu) =>
    Boolean(lien) && lien.projet === vu?.id && vu.fichiers.some((f) => f.nom === lien.fichier);
  const lienExemple = montreDe(exempleVu);
  const lienOuvrable = lienExemple || montreDe(projet);
  const erreurAffichee = useMemo(
    () => explication && { ...explication, lien: lienOuvrable ? explication.lien : null },
    [explication, lienOuvrable],
  );
  // The line asked for, marked until the error goes, whatever line the cause gives it.
  // Another jeton at each click: the cursor goes back to the line, even if it is the same.
  const [ligneVue, setLigneVue] = useState(null); // { explication, jeton }
  const erreurVue =
    lienOuvrable && ligneVue?.explication === explicationGenerale
      ? { ...lien, jeton: ligneVue.jeton }
      : null;
  const erreurExemple = lienExemple ? erreurVue : null;
  const erreurProjet = lienExemple ? null : erreurVue;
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
  const [conseilVisible, setConseilVisible] = useState(() => !conseilDejaVu());
  // A closed message about the project comes back when its cause comes back
  // (fermesApres), adjusted during the render that sees the cause change.
  const [fermes, setFermes] = useState({ lectureSeule: false, erreur: false });
  const causesActuelles = { lectureSeule, etatEnregistrement, idProjet: projet?.id };
  const [causes, setCauses] = useState(causesActuelles);
  if (
    causes.lectureSeule !== lectureSeule ||
    causes.etatEnregistrement !== etatEnregistrement ||
    causes.idProjet !== projet?.id
  ) {
    setCauses(causesActuelles);
    setFermes(fermesApres(fermes, causes, causesActuelles));
  }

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
  // One message at a time, in this order; closing one only marks that one as
  // seen, so the next shows.
  const quiParle = avis
    ? 'avis'
    : avisOuverture
      ? 'ouverture'
      : info && infoVue !== info && avisInfo
        ? 'info'
        : !lienVu && avisLien
          ? 'lien'
          : exemples.introuvable
            ? 'exemple'
            : null;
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
  const avisAffiche =
    { avis, ouverture: avisOuverture, info: avisInfo, lien: avisLien, exemple: avisIntrouvable }[
      quiParle
    ] ?? null;
  // Below the header, a single message: the others wait until it is closed.
  const message = messageAffiche({
    avis: Boolean(quiParle),
    conflit: etatEnregistrement === 'conflit',
    erreur: etatEnregistrement === 'erreur' && !fermes.erreur,
    lectureSeule: lectureSeule && !fermes.lectureSeule,
    conseil: conseilVisible,
  });
  // A new one under the header takes the place of what « Insérer » said.
  const enTete = message === 'avis' ? avisAffiche.texte : message;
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

  function fermerConseil() {
    marquerConseilVu();
    fermerMessage(() => setConseilVisible(false));
  }

  const boutonFermer = (fermer) => (
    <button type="button" className="bouton bouton-bordure" onClick={() => fermerMessage(fermer)}>
      {TEXTES.fermerMessage}
    </button>
  );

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
    if (reussi !== true || type === 'suppressionCarte') miseEnPage.donnerFocus('perdu');
    else rendreFocus(type === 'suppression' ? 'onglet' : 'editeur');
  }

  function voirLigne(cible) {
    setLigneVue((vue) => ({ explication: explicationGenerale, jeton: (vue?.jeton ?? 0) + 1 }));
    if (lienExemple) {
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

  async function toutTelecharger() {
    const lu = await liaison.fichiers.toutLire();
    if (!lu) return;
    const phrases = [];
    if (lu.zip) {
      const nom = TEXTES.nomCopieCarte;
      telechargerOctets({ nom, octets: lu.zip, type: 'application/zip' });
      phrases.push(TEXTES.carteTelechargement(nom));
    } else if (!lu.ignores.length) phrases.push(TEXTES.copieVide);
    if (lu.ignores.length) phrases.push(TEXTES.copieIgnores(lu.ignores));
    setAvis({ texte: phrases.join(' '), persistant: lu.ignores.length > 0 });
  }

  function essayerSurCarte(aLancer) {
    if (simule) viser('carte');
    miseEnPage.lancer('carte');
    liaison.essayerProjet(aLancer);
    suivreCarte(aLancer);
  }

  // In mirror, after the board and without waiting for it: the same project in the
  // simulator. The console stays that of the board. An engine not ready yet follows the
  // next run.
  function suivreCarte(aLancer) {
    // During the reload after a program, the run waits for the engine (executer); after
    // a failed loading, it loads it again, and a new failure is told again.
    if (suitCarte === 'suit' || suitCarte === 'echec') {
      simulateur.executer(aLancer);
      setLancementMiroir(simulateur.lancement);
    } else if (suitCarte === 'chargement') simulateur.preparer();
  }

  // The last one run in the simulator, for « Réessayer ».
  const simuleEnDernier = useRef(null);
  function essayerDansSimulateur(aLancer) {
    simuleEnDernier.current = aLancer;
    miseEnPage.lancer('simulateur');
    liaison.oublierMessages();
    simulateur.executer(aLancer);
  }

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
        arreter: boutons.arreter || (arreteMiroir && simulateur.arretPossible),
        onEssayer: () => essayerSurCarte(projet),
        onArreter: arreteMiroir
          ? () => {
              liaison.arreter();
              simulateur.arreter();
            }
          : liaison.arreter,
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
    : erreurAffichee;

  const messagesSimulateur = simulee && (
    <MessagesSimulateur
      simulateur={simulateur}
      onReessayer={() => {
        const dernier = simuleEnDernier.current;
        essayerDansSimulateur(dernier?.id === projet?.id ? projet : dernier);
        miseEnPage.donnerFocus('perdu');
      }}
    />
  );

  // An error of the simulator that the board did not have: told in its panel, not in
  // the console of the board.
  const arretMiroir =
    miroir &&
    parMiroir &&
    simulateur.fin === 'erreur' &&
    !(etatSession.traceback || etatSession.traceConsole)
      ? texteArret({ traceback: simulateur.traceback, sortie: simulation.sortie })
      : null;
  const panneauSimulateur = (enBas) => (
    <PanneauSimulateur
      simulateur={simulateur}
      miroir={vueMiroir({ etat: suitCarte, carteTourne: programme, parMiroir })}
      arret={arretMiroir}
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
      onChoisir={viser}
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
    (miroir
      ? (exempleSurCarte && 'carte') || (exempleSimule && 'simulateur')
      : (exempleSimule && 'simulateur') || (exempleSurCarte && 'carte'));

  const messagesCarte = (premier = null) => (
    <MessagesCarte
      etatCarte={etatCarte}
      etatSession={etatSession}
      choisirCarte={simule}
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
              onEnvoyer={() => {
                liaison.envoyerProjet(projet);
                suivreCarte(projet);
              }}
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
      <div className={insertion ? 'messages messages-caches' : 'messages'}>
        {message === 'avis' && (
          <Avis
            avis={avisAffiche}
            onFermer={() =>
              fermerMessage(() => {
                if (quiParle === 'avis') setAvis(null);
                else if (quiParle === 'ouverture') ouverture.fermer();
                else if (quiParle === 'info') setInfoVue(info);
                else if (quiParle === 'exemple') exemples.onIntrouvableVu();
                else setLienVu(true);
              })
            }
          />
        )}
        {message === 'conflit' && (
          <div className="alerte" role="alert">
            <p>{TEXTES.conflitEnregistrement}</p>
            <div className="alerte-actions">
              <button type="button" className="bouton bouton-bordure" onClick={recharger}>
                {TEXTES.rechargerProjet}
              </button>
              <button type="button" className="bouton bouton-bordure" onClick={garderCopie}>
                {TEXTES.garderCopie}
              </button>
            </div>
          </div>
        )}
        {message === 'erreur' && (
          <div className="alerte" role="alert">
            <p>{TEXTES.erreurStockage}</p>
            {boutonFermer(() => setFermes({ ...fermes, erreur: true }))}
          </div>
        )}
        {message === 'lectureSeule' && (
          <div className="lecture-seule" role="status">
            <p>{TEXTES.projetOuvertAilleurs}</p>
            {boutonFermer(() => setFermes({ ...fermes, lectureSeule: true }))}
          </div>
        )}
        {message === 'conseil' && (
          <div className="conseil" role="note">
            <p>{TEXTES.conseilPremierLancement}</p>
            <button type="button" className="bouton bouton-bordure" onClick={fermerConseil}>
              {TEXTES.conseilFermer}
            </button>
          </div>
        )}
      </div>
      <div className="corps">
        <Disposition
          presentation={presentation.actif}
          echelle={presentation.echelle}
          prefs={prefs}
          places={places}
          ongletBas={miseEnPage.ongletBas}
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
                  ligne={erreurExemple}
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
                      erreur={erreurProjet}
                      onVoirReference={voirReference}
                      echelle={presentation.actif ? presentation.echelle : 1}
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
              onglets={miseEnPage.ongletsBas}
              onglet={miseEnPage.ongletBas}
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
                <Courbes
                  key={cible}
                  courbes={sortieVue.courbes}
                  nomProjet={projet?.nom ?? ''}
                  duree={dureeCourbes}
                  onDuree={setDureeCourbes}
                  pause={pausesCourbes[cible]}
                  onPause={(pause) => setPausesCourbes((p) => ({ ...p, [cible]: pause }))}
                />
              }
              analyseur={
                <Analyseur
                  key={cible}
                  {...analyseurVu}
                  reglages={reglagesAnalyseur[cible]}
                  onReglages={(reglages) =>
                    setReglagesAnalyseur((tous) => ({ ...tous, [cible]: reglages }))
                  }
                  nomProjet={projet?.nom ?? ''}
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
        onFermer={fermerDialogue}
      />
      <Encart encart={etatSession.encart} repl={liaison.repl} onRepondre={liaison.repondre} />
      <InfoBulle />
    </div>
  );
}
