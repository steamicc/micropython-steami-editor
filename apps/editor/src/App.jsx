import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Bandeau, idBascule } from './disposition/Bandeau.jsx';
import { Disposition } from './disposition/Disposition.jsx';
import { fermesApres, messageAffiche } from './disposition/messages.mjs';
import { PanneauBas } from './disposition/PanneauBas.jsx';
import { PanneauGauche } from './disposition/PanneauGauche.jsx';
import {
  basculer,
  choisirOnglet,
  choisirOngletGauche,
  ecrirePreferences,
  lirePreferences,
  montrerOngletGauche,
} from './disposition/preferences.mjs';
import { placer } from './disposition/places.mjs';
import { aSaPlaceIci, useLibres } from './disposition/useLibres.js';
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
  programmeTourne,
  statutBandeau,
} from './carte/essai.mjs';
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
import { avisCopie, idApercu } from './exemples/apercu.mjs';
import { exempleAOuvrir, retirerExemple } from './exemples/catalogue.mjs';
import { PanneauExemples } from './exemples/PanneauExemples.jsx';
import { useExemples } from './exemples/useExemples.js';
import { erreurExpliquee } from './erreurs/explications.mjs';
import { conseilDejaVu, marquerConseilVu } from './projet/conseil.mjs';
import { useOuverture } from './partage/useOuverture.js';
import { FICHIER_PRINCIPAL, estPython } from './projet/projet.mjs';
import { useProjet } from './projet/useProjet.js';
import { Preparer, peutQuitterPreparer, usePreparationEnCours } from './preparer/Preparer.jsx';
import { MessageInsertion } from './reference/MessageInsertion.jsx';
import { PanneauReference } from './reference/PanneauReference.jsx';
import { useReference } from './reference/useReference.js';
import { telechargerOctets } from './telechargement.mjs';
import { TEXTES } from './textes/fr.mjs';

// Shortcuts of the layout, matched on the physical key (e.code) so they work
// whatever the keyboard layout.
function panneauDuRaccourci(e) {
  // Cmd on macOS, Ctrl elsewhere.
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey) return null;
  if (e.altKey) return null;
  if (e.code === 'KeyB') return 'gauche';
  if (e.code === 'KeyJ') return 'bas';
  return null;
}

// The messages under the header.
const SELECTEUR_MESSAGES = '.avis, .alerte, .lecture-seule, .conseil';

// Where the focus goes in a side panel opened over the code: its tab, its first
// button or its link.
const SELECTEUR_ENTREE = '[role="tab"][aria-selected="true"], button:not(:disabled), a[href]';

// The tab shown for the example of the address. In a narrow window the left panel
// stays folded, as it would cover the preview, and its preference does not change.
const preferencesDemande = (prefs) =>
  aSaPlaceIci('gauche')
    ? montrerOngletGauche(prefs, 'exemples')
    : choisirOngletGauche(prefs, 'exemples');

// #preparer: « Préparer les cartes », a view of its own; the editor otherwise.
const vueDeLAdresse = () => (window.location.hash === '#preparer' ? 'preparer' : 'editeur');

export function App() {
  const [vue, setVue] = useState(vueDeLAdresse);
  // The project lives above the views: back from #preparer, the student finds
  // the one left (a share link is not opened again), and the messages about it
  // already closed stay closed. A tab opened on #preparer opens it (and takes
  // its lock) only when it first shows the editor.
  const [editeurVu, setEditeurVu] = useState(vue === 'editeur');
  if (vue === 'editeur' && !editeurVu) setEditeurVu(true);
  const etatProjet = useProjet(editeurVu);
  const [vus, setVus] = useState({ lien: false, info: null });
  useEffect(() => {
    const suivre = (e) => {
      // A board being prepared: stay, unless leaving is allowed (Preparer.jsx).
      if (e.oldURL?.endsWith('#preparer') && vueDeLAdresse() !== 'preparer') {
        if (!peutQuitterPreparer()) {
          window.history.replaceState(window.history.state, '', '#preparer');
          return;
        }
      }
      setVue(vueDeLAdresse());
    };
    window.addEventListener('hashchange', suivre);
    return () => window.removeEventListener('hashchange', suivre);
  }, []);
  return vue === 'preparer' ? (
    <Preparer />
  ) : (
    <VueEditeur etatProjet={etatProjet} vus={vus} onVus={setVus} />
  );
}

function VueEditeur({ etatProjet, vus, onVus }) {
  // The example of the address (?exemple=), shown with its tab; the address is
  // cleaned at once.
  const [demande] = useState(() => exempleAOuvrir());
  const [prefs, setPrefs] = useState(() =>
    demande?.id ? preferencesDemande(lirePreferences()) : lirePreferences(),
  );
  // For what ends after a wait: the preferences may have changed since the click.
  const prefsVues = useRef(prefs);
  useEffect(() => {
    prefsVues.current = prefs;
  });
  // The side panel opened over the code for lack of room, or null: never stored.
  // Forgotten as soon as it has its room again, its preference decides then.
  const libres = useLibres();
  const [dessus, setDessus] = useState(null);
  if (dessus && libres[dessus]) setDessus(null);
  // The bottom panel in the place of the code and of the side panels: never stored.
  // What shows something there ends it.
  const [agrandiVoulu, setAgrandi] = useState(false);
  const agrandi = agrandiVoulu && prefs.bas;
  // Nothing on the right yet: the place of the simulator to come (places.mjs,
  // Disposition.jsx). Its button and its shortcut come with it.
  const places = { ...placer({ libres, prefs, dessus }), droite: 'masque' };
  const visibles = {
    gauche: !agrandi && places.gauche !== 'masque',
    bas: prefs.bas,
  };
  const dessusVu = useRef(null);
  useEffect(() => {
    dessusVu.current = dessus;
  });
  const panneauDessus = useRef(null);
  const vueApercu = useRef(null);
  useEffect(() => {
    retirerExemple();
    if (demande?.id) ecrirePreferences(prefsVues.current);
  }, [demande]);
  const racine = useRef(null);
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
  const [pauseCourbes, setPauseCourbes] = useState(null);
  // So do the settings of the logic analyser (its capture is in useCarte).
  const [reglagesAnalyseur, setReglagesAnalyseur] = useState({
    broches: ['P1'],
    frequence: FREQUENCE_DEFAUT,
    echantillons: ECHANTILLONS_DEFAUT,
    declenchement: null,
  });
  // And the Exemples tab: its search, its open groups, the example shown.
  const exemples = useExemples(visibles.gauche && prefs.ongletGauche === 'exemples', demande);
  const { apercu } = exemples;
  const { navigateur, webusb, etatSession, arretPossible } = liaison;
  // A board being prepared (#preparer left during its bilan, confirmed): the
  // board actions of the editor wait for its end.
  const preparation = usePreparationEnCours();
  const etatCarte = preparation ? { ...liaison.etatCarte, occupee: true } : liaison.etatCarte;
  const absent = webusb ? null : TEXTES.carteInaccessible[navigateur];
  const boutons = etatBoutons({ webusb, etatCarte, etatSession, arretPossible });
  const statut = statutBandeau(etatCarte, etatSession);
  const programme = programmeTourne(etatSession);
  // A line on its way, or the prompt looked for, does not close the field: the
  // next line can be typed.
  const etatSaisie = !etatCarte.connectee
    ? 'carte'
    : programme
      ? 'programme'
      : boutons.saisie || ['ouverture', 'ecriture'].includes(etatSession.saisie)
        ? etatSession.saisie === 'bloc'
          ? 'bloc'
          : 'possible'
        : 'occupee';
  const actionsProjet = useRef(null);
  // A short message under the header (link copied, entries ignored...).
  const [avis, setAvis] = useState(null);
  // What « Insérer » says, above the code (MessageInsertion.jsx). Meanwhile the message
  // under the header is hidden but keeps its room: nothing moves.
  const [insertion, setInsertion] = useState(null);
  // The file shown is kept here too: hiding a panel must not change it.
  const [fichierChoisi, setFichierChoisi] = useState(FICHIER_PRINCIPAL);
  const [renommage, setRenommage] = useState(null);
  // The dialog of the Fichiers tab: see DialoguesFichiers.
  const [dialogue, setDialogue] = useState(null);
  const [focusDemande, setFocusDemande] = useState(null);
  // The question goes with the file or the board: the next board could be another
  // one, with a file of that name too.
  if (
    dialogue?.type === 'suppressionCarte' &&
    !etatSession.flash?.liste.some((f) => f.nom === dialogue.nom)
  ) {
    setDialogue(null);
    // The title of the section takes the focus first; its panel may be hidden.
    setFocusDemande({ cible: 'perdu' });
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
    onRepondu() {
      setAgrandi(false);
      fermerDessus('editeur');
    },
  });
  // What it says of an insertion is for this code, until it changes.
  if (insertion && insertion.insertion !== codeVu) setInsertion(null);
  // The Python error explained above the output. Its line can be shown as long as
  // its project is on screen, with the file: it may have changed since the run.
  const { traceback, traceConsole, lancement } = etatSession;
  const explication = useMemo(
    () => erreurExpliquee({ traceback, traceConsole, lancement }),
    [traceback, traceConsole, lancement],
  );
  const lien = explication?.lien;
  const lienOuvrable = Boolean(lien) && lien.projet === projet?.id && noms.includes(lien.fichier);
  const erreurAffichee = useMemo(
    () => explication && { ...explication, lien: lienOuvrable ? explication.lien : null },
    [explication, lienOuvrable],
  );
  // The line asked for, marked until the error goes. Another jeton at each click:
  // the cursor goes back to the line, even if it is the same.
  const [ligneVue, setLigneVue] = useState(null); // { lien, jeton }
  const erreurVue =
    lienOuvrable && ligneVue?.lien === lien ? { ...lien, jeton: ligneVue.jeton } : null;
  // A Python error is explained in the console only: when one comes while
  // another tab is shown, show the console, kept like a click on its tab.
  // Adjusted during the render that sees the error come, written once shown.
  const erreurPresente = Boolean(traceback || traceConsole);
  const [erreurConnue, setErreurConnue] = useState(erreurPresente);
  const [ongletParErreur, setOngletParErreur] = useState(null);
  if (erreurConnue !== erreurPresente) {
    setErreurConnue(erreurPresente);
    if (erreurPresente && prefs.ongletBas !== 'console') {
      const suivantes = choisirOnglet(prefs, 'console');
      setPrefs(suivantes);
      setOngletParErreur(suivantes);
    }
  }
  useEffect(() => {
    if (ongletParErreur) ecrirePreferences(ongletParErreur);
  }, [ongletParErreur]);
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

  // Before the first paint: a key pressed as soon as the page shows must reach
  // the container that listens to the shortcuts, not <body>.
  useLayoutEffect(() => {
    racine.current?.focus();
  }, []);

  // Hiding the panel that holds the focus, from its button or with a narrower
  // window, drops it on <body>, outside the container that listens to the
  // shortcuts: take it back.
  function reprendreFocus() {
    const racineEl = racine.current;
    if (racineEl && !racineEl.contains(document.activeElement)) racineEl.focus();
  }
  useEffect(() => {
    reprendreFocus();
  }, [prefs, places.gauche, agrandi]);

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
    pret: Boolean(projet),
    actionsProjet,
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
            montrerAvecOnglet('exemples');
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
      if (dessus) {
        setDessus(null);
        setFocusDemande({ cible: 'editeur' });
      }
    }
  }
  // « Annuler » goes away when the shared project opens.
  useEffect(() => {
    if (ouverture.phase === 'ouverture') reprendreFocus();
  }, [ouverture.phase]);
  useEffect(() => {
    if (!idProjet) return undefined;
    reprendreFocus();
    const image = requestAnimationFrame(reprendreFocus);
    return () => cancelAnimationFrame(image);
  }, [idProjet]);

  function changer(suivantes) {
    setPrefs(suivantes);
    ecrirePreferences(suivantes);
  }

  // cible: where the focus goes; null: the panel puts it somewhere itself.
  function ouvrirDessus(panneau, cible = 'dessus') {
    setAgrandi(false);
    setDessus(panneau);
    if (cible) setFocusDemande({ cible });
  }

  // Nothing when no panel is over the code: the focus stays where it is.
  function fermerDessus(cible, panneau = dessusVu.current) {
    if (!dessusVu.current) return;
    setDessus(null);
    setFocusDemande({ cible, panneau });
  }

  // For a message that names what a hidden panel shows.
  function montrerPanneau(panneau, suivantes = prefs, cible = 'dessus') {
    setAgrandi(false);
    if (libres[panneau]) {
      changer({ ...suivantes, [panneau]: true });
      if (dessus) {
        setDessus(null);
        setFocusDemande({ cible: 'bascule', panneau });
      }
      return;
    }
    if (suivantes !== prefs) changer(suivantes);
    ouvrirDessus(panneau, cible);
  }

  // From a button of the header or a shortcut. Without its room, the panel opens
  // over the code and the preference does not change. The left panel beside the
  // code takes the place of the right one over it.
  function basculerPanneau(panneau) {
    if (agrandi) {
      setAgrandi(false);
      // Hidden by the enlarged panel: asked for, it shows.
      if (panneau !== 'bas') {
        montrerPanneau(panneau);
        return;
      }
    }
    if (panneau === 'bas') changer(basculer(prefs, panneau));
    else if (libres[panneau]) {
      changer(basculer(prefs, panneau));
      fermerDessus('bascule', panneau);
    } else if (dessus === panneau) fermerDessus('bascule');
    else ouvrirDessus(panneau);
  }

  function montrerAvecOnglet(onglet) {
    montrerPanneau('gauche', choisirOngletGauche(prefs, onglet));
  }

  // From the help on a name of the code.
  function voirReference(cible) {
    reference.ouvrir(cible);
    montrerPanneau('gauche', choisirOngletGauche(prefs, 'reference'), null);
  }

  // A message closed from its button takes the focus with it: give it back to
  // the container that listens to the shortcuts. A message that closes by
  // itself leaves the focus where it is (the code being typed).
  function fermerMessage(fermer) {
    const dansMessage = document.activeElement?.closest(SELECTEUR_MESSAGES);
    fermer();
    if (dansMessage) racine.current?.focus();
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
    fermerDessus('editeur');
  }

  function voirExemple(id) {
    exemples.liste.onChoisir(id);
    fermerDessus('apercu');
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
  // the project: the preview makes way for it, and so does a panel over the code,
  // unless the focus has nothing to do there (a file deleted).
  function rendreFocus(cible) {
    exemples.fermer();
    setAgrandi(false);
    if (cible === 'onglet' && dessus) {
      setFocusDemande({ cible: 'dessus' });
      return;
    }
    setDessus(null);
    setFocusDemande({ cible });
  }

  // Added or renamed: the focus goes to the code. Deleted: to the active tab, as the
  // button is gone. Otherwise it is back on the button, unless its panel folded
  // meanwhile.
  function fermerDialogue(reussi) {
    const type = dialogue?.type;
    setDialogue(null);
    if (reussi !== true || type === 'suppressionCarte') setFocusDemande({ cible: 'perdu' });
    else rendreFocus(type === 'suppression' ? 'onglet' : 'editeur');
  }

  function voirLigne(cible) {
    setFichierChoisi(cible.fichier);
    setLigneVue((vue) => ({ lien: cible, jeton: (vue?.jeton ?? 0) + 1 }));
    rendreFocus('editeur');
  }

  useEffect(() => {
    if (!focusDemande) return;
    const { cible, panneau } = focusDemande;
    if (cible === 'editeur') editeur.current?.focus();
    else if (cible === 'apercu') vueApercu.current?.focus();
    else if (cible === 'perdu') reprendreFocus();
    else if (cible === 'bascule') document.getElementById(idBascule(panneau))?.focus();
    else if (cible === 'dessus') {
      const zone = panneauDessus.current;
      (zone?.querySelector(SELECTEUR_ENTREE) ?? zone)?.focus();
    } else document.getElementById(idOnglet(nomActif))?.focus();
  }, [focusDemande]); // eslint-disable-line react-hooks/exhaustive-deps

  const montrerAGauche = (onglet) => changer(choisirOngletGauche(prefsVues.current, onglet));

  // The example goes in a new project; the one left can be opened again.
  function ouvrirExemple({ nom, fichiers }) {
    const quitte = projet.id;
    const revenir = (id) =>
      actionsProjet.current?.rouvrir(id, () => {
        setAvis(null);
        montrerAGauche('exemples');
      });
    actionsProjet.current?.ouvrir({ nom, fichiers }, async () => {
      setFichierChoisi(FICHIER_PRINCIPAL);
      montrerAGauche('fichiers');
      const projets = await listerProjets().catch(() => []);
      setAvis(avisCopie({ nom, quitte, projets, revenir }));
    });
  }

  // The files of the board. Reading gives null when it did not end: the reason
  // is under the code.
  async function ouvrirDeLaCarte(nom) {
    const octets = await liaison.fichiers.lire(nom);
    if (!octets) return;
    let nouveau;
    try {
      nouveau = projetDepuisCarte(nom, octets);
    } catch (e) {
      setAvis({ texte: e.message, erreur: true });
      return;
    }
    actionsProjet.current?.ouvrir(nouveau, () => {
      setFichierChoisi(nom);
      fermerDessus('editeur');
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

  function surTouche(e) {
    // Not the Escape of a field that has its own use for it. In the search, the
    // browser would clear the text.
    if (e.key === 'Escape' && dessus && !e.defaultPrevented) {
      e.preventDefault();
      fermerDessus('bascule');
      return;
    }
    if (e.key === 'Escape' && agrandi && !e.defaultPrevented) {
      e.preventDefault();
      setAgrandi(false);
      return;
    }
    const panneau = panneauDuRaccourci(e);
    if (!panneau) return;
    e.preventDefault();
    basculerPanneau(panneau);
  }

  const messagesCarte = (premier = null) => (
    <MessagesCarte
      etatCarte={etatCarte}
      etatSession={etatSession}
      onMontrer={{
        fichiers:
          visibles.gauche && prefs.ongletGauche === 'fichiers'
            ? null
            : () => montrerAvecOnglet('fichiers'),
        carte: () => ouvrirDeroulant(ID_CARTE),
      }}
    >
      {premier}
    </MessagesCarte>
  );

  return (
    <div className="application" ref={racine} tabIndex={-1} onKeyDown={surTouche}>
      <Bandeau
        visibles={visibles}
        onBasculer={basculerPanneau}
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
              onEssayer={() => liaison.essayerProjet(projet)}
              onArreter={liaison.arreter}
              onEnvoyer={() => liaison.envoyerProjet(projet)}
            />
          )
        }
        carte={
          <PastilleCarte
            navigateur={navigateur}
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
            ref={actionsProjet}
            projet={projet}
            ouvrirProjet={ouvrirProjet}
            creerEtOuvrir={creerEtOuvrir}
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
          prefs={prefs}
          places={places}
          agrandi={agrandi}
          onFermerDessus={() => fermerDessus('bascule')}
          refDessus={panneauDessus}
          messages={messagesCarte()}
          onTailles={(tailles) => changer({ ...prefs, tailles })}
          gauche={
            <PanneauGauche
              onglet={prefs.ongletGauche}
              onChoisir={(onglet) => changer(choisirOngletGauche(prefs, onglet))}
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
                  ref={vueApercu}
                  onFermer={() => rendreFocus('editeur')}
                  ouvrable={Boolean(projet)}
                  onOuvrir={ouvrirExemple}
                  absent={absent}
                  boutons={boutons}
                  enCours={programme && lancement?.projet === idApercu(apercu.exemple)}
                  nomProjet={projet?.nom ?? ''}
                  onEssayer={liaison.essayerProjet}
                  onArreter={liaison.arreter}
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
                      erreur={erreurVue}
                      onVoirReference={voirReference}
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
              onglet={prefs.ongletBas}
              onChoisir={(onglet) => changer(choisirOnglet(prefs, onglet))}
              agrandi={agrandi}
              onAgrandir={setAgrandi}
              console={
                <Console
                  generation={liaison.generation}
                  sortie={liaison.sortie}
                  traceback={traceback}
                  erreur={erreurAffichee}
                  onVoir={voirLigne}
                  enCours={programme}
                  essayer={apercu ? TEXTES.exempleEssayer : TEXTES.essayer}
                  onEffacer={liaison.effacerConsole}
                  saisie={{ etat: etatSaisie, ...liaison.saisie }}
                />
              }
              courbes={
                <Courbes
                  courbes={liaison.courbes}
                  nomProjet={projet?.nom ?? ''}
                  duree={dureeCourbes}
                  onDuree={setDureeCourbes}
                  pause={pauseCourbes}
                  onPause={setPauseCourbes}
                />
              }
              analyseur={
                <Analyseur
                  analyseur={liaison.analyseur}
                  onAnnuler={liaison.arretPossible ? liaison.arreter : null}
                  possible={boutons.fichiers}
                  programme={programme}
                  reglages={reglagesAnalyseur}
                  onReglages={setReglagesAnalyseur}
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
