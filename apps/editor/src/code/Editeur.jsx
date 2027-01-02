// CodeMirror 6 editor. One EditorState is kept per file, so that the undo
// history stays specific to each file; a single EditorView shows the active one.
import { useEffect, useEffectEvent, useImperativeHandle, useRef, useState } from 'react';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { python } from '@codemirror/lang-python';
import {
  HighlightStyle,
  bracketMatching,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from '@codemirror/language';
import { Compartment, EditorState, Prec, StateEffect, StateField } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  drawSelection,
  highlightActiveLine,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { FICHIER_PRINCIPAL, estPython } from '../projet/projet.mjs';
import { chargeurAide } from '../reference/chargeurs.mjs';
import { decaler, pose, poser, retirer } from '../reference/pose.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { estNom, messageDe } from '../verification/message.mjs';
import { apresLecture, curseurSuivi } from './curseur.mjs';
import { ligneAMarquer } from './erreur.mjs';
import {
  aProchaine,
  extensionObservee,
  ligneMarquee,
  poserObservee,
  poserProchaine,
} from './observee.mjs';

// Syntax colours read from semantic tokens (tokens.css) so light and dark themes stay in sync.
const COLORATION = HighlightStyle.define([
  {
    tag: [tags.keyword, tags.controlKeyword, tags.moduleKeyword],
    color: 'var(--syntaxe-mot-cle)',
  },
  { tag: [tags.string, tags.special(tags.string)], color: 'var(--syntaxe-chaine)' },
  { tag: [tags.number, tags.bool, tags.null], color: 'var(--syntaxe-nombre)' },
  {
    tag: [tags.function(tags.variableName), tags.function(tags.propertyName)],
    color: 'var(--syntaxe-fonction)',
  },
  { tag: tags.comment, color: 'var(--syntaxe-commentaire)' },
]);

// The app shortcuts (Ctrl+B, Ctrl+J) are heard by the container
// around the editor: CodeMirror must not do anything else with them. Handling
// them here only stops its own bindings; the event still bubbles up.
const RACCOURCIS_APPLICATION = Prec.highest(
  keymap.of(['Mod-b', 'Mod-Alt-b', 'Mod-j'].map((key) => ({ key, run: () => true }))),
);

const ID_AIDE = 'code-aide';

// toggleTabFocusMode is Ctrl+M, and Shift+Alt+M on macOS.
const MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform ?? '');
const RACCOURCI_SORTIE = MAC ? 'Maj+Alt+M' : 'Ctrl+M';

// Data files have no colours.
const reglageLangage = new Compartment();
const langage = (nom) => (estPython(nom) ? python() : []);

// The help on the code comes after the editor (one for the page): null until then.
const reglageAide = new Compartment();
// fichiers: those of the project, which give modules and may hide one of the API. Only one is
// written at a time: the others are read when it is shown.
const aidePour = (nom, fichiers, figee, voir, aide) =>
  aide && estPython(nom) ? aide(nom, fichiers, figee, voir) : [];

// The mistakes shown while typing: they come after the editor too.
const reglageVerification = new Compartment();
const verificationPour = (nom, fichiers, verificateur) =>
  verificateur && estPython(nom) ? verificateur.pour(nom, fichiers) : [];

const reglageLecture = new Compartment();
// Read-only: the code stays reachable with the keyboard (to read and select it).
const lecture = (figee) => [
  EditorState.readOnly.of(figee),
  EditorView.editable.of(!figee),
  ...(figee ? [EditorView.contentAttributes.of({ tabindex: '0' })] : []),
];

const poserLigne = StateEffect.define();
const ligneErreur = StateField.define({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) {
      if (!e.is(poserLigne)) continue;
      const n = e.value;
      deco =
        n && n >= 1 && n <= tr.state.doc.lines
          ? Decoration.set([
              Decoration.line({ class: 'cm-ligne-erreur' }).range(tr.state.doc.line(n).from),
            ])
          : Decoration.none;
    }
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

const THEME = EditorView.theme({
  '&': {
    height: '100%',
    fontSize: 'calc(0.84375rem * var(--echelle, 1))',
    backgroundColor: 'var(--surface)',
    color: 'var(--encre)',
  },
  '&.cm-focused': { outline: '2px solid var(--accent-texte)', outlineOffset: '-2px' },
  '.cm-scroller': {
    fontFamily: "'JetBrains Mono', ui-monospace, monospace",
    // What is typed, as typed: != is not one sign.
    fontVariantLigatures: 'none',
    lineHeight: 'calc(22px * var(--echelle, 1))',
  },
  // At the end, the room of « Erreur ligne N », which lies over the code; on the
  // right, 12 px keep the end of a line clear of the 24 px separator grab band.
  '.cm-content': { padding: '4px 12px calc(var(--cible) + 12px) 0', caretColor: 'var(--encre)' },
  '.cm-gutters': {
    backgroundColor: 'var(--surface-subtile)',
    color: 'var(--syntaxe-commentaire)',
    borderRight: '1px solid var(--surface-douce)',
  },
  // On the left, the room of the mark of a mistake: it moves nothing when it comes.
  '.cm-lineNumbers .cm-gutterElement': { paddingLeft: '1.2em' },
  // See-through: the selection is drawn under the lines.
  '.cm-activeLine': { backgroundColor: 'var(--code-ligne-active)' },
  '.cm-activeLineGutter': { backgroundColor: 'var(--accent-fond)', color: 'var(--gris)' },
  '.cm-ligne-erreur': { backgroundColor: 'var(--code-ligne-erreur)' },
});

// « Erreur ligne N » lies over the end of the code: the line being written does not stay
// under it. After the scrolling of CodeMirror itself, which comes with the next image.
function degager(view) {
  const trouver = () => view.dom.closest('.code-conteneur')?.querySelector('.code-erreur');
  if (!trouver()) return;
  requestAnimationFrame(() =>
    view.requestMeasure({
      key: 'degager',
      read() {
        const { head } = view.state.selection.main;
        const curseur = view.coordsAtPos(head);
        const fin = view.coordsAtPos(view.state.doc.lineAt(head).to);
        const bouton = trouver()?.getBoundingClientRect();
        if (!curseur || !fin || !bouton) return 0;
        const dessous =
          fin.right > bouton.left && curseur.bottom > bouton.top && curseur.top < bouton.bottom;
        const place = curseur.top - view.scrollDOM.getBoundingClientRect().top;
        return dessous ? Math.min(place, curseur.bottom - bouton.top + 4) : 0;
      },
      write(hauteur) {
        if (hauteur > 0) view.scrollDOM.scrollTop += hauteur;
      },
    }),
  );
}
const degagement = EditorView.updateListener.of(
  ({ view, docChanged, selectionSet, transactions }) => {
    if (!docChanged && !selectionSet) return;
    if (transactions.some((t) => t.isUserEvent('select.pointer'))) return;
    degager(view);
  },
);

// surCurseur(ligne) and surDeplacee(ligne): for main.py only, the line of the cursor, and
// that of the observed one when a change of the text moves or removes it.
function suivreLignes(nom, { surCurseur, surDeplacee }) {
  if (nom !== FICHIER_PRINCIPAL) return [];
  return EditorView.updateListener.of(({ state, startState, docChanged, selectionSet }) => {
    if (docChanged || selectionSet) surCurseur(ligneCourante(state));
    const marquee = ligneMarquee(state);
    if (docChanged && marquee !== ligneMarquee(startState)) surDeplacee(marquee);
  });
}
const ligneCourante = (etat) => etat.doc.lineAt(etat.selection.main.head).number;

function etatPour({ nom, contenu, figee, aide, verification, idAide, surChangement, lignes }) {
  return EditorState.create({
    doc: contenu,
    extensions: [
      lineNumbers(),
      history(),
      drawSelection(),
      indentOnInput(),
      bracketMatching(),
      highlightActiveLine(),
      EditorState.tabSize.of(4),
      indentUnit.of('    '),
      reglageLangage.of(langage(nom)),
      reglageAide.of(aide),
      reglageVerification.of(verification),
      // Not with the help: CodeMirror redraws everything when they change.
      EditorState.phrases.of(TEXTES.codePhrases),
      syntaxHighlighting(COLORATION),
      ligneErreur,
      extensionObservee(nom),
      suivreLignes(nom, lignes),
      pose,
      curseurSuivi,
      degagement,
      THEME,
      EditorView.contentAttributes.of({ 'aria-describedby': idAide }),
      RACCOURCIS_APPLICATION,
      keymap.of([indentWithTab, ...historyKeymap, ...defaultKeymap]),
      reglageLecture.of(lecture(figee)),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) surChangement(u.state.doc.toString());
      }),
    ],
  });
}

export function Editeur({
  fichier,
  fichiers,
  renommage = null,
  lectureSeule,
  surModification,
  erreur = null,
  idAide = ID_AIDE,
  onVoirReference = null,
  echelle = 1,
  verifiee = true,
  observee = null,
  surLigne = null,
  surObserveeDeplacee = null,
  // The next line of a step by step, { ligne, variables (another one at each stop) }, or null.
  prochaine = null,
  ref,
}) {
  const liste = fichiers.map((f) => f.nom).join('\n');
  // Tab indents: the way out shows once it was pressed, when it is looked for.
  const [tabule, setTabule] = useState(false);
  const hote = useRef(null);
  const vue = useRef(null);
  const etats = useRef(new Map());
  // Name of the file shown, and the token of the last error whose line got the
  // cursor.
  const courant = useRef(null);
  const jetonPlace = useRef(null);
  // Last rename taken into account: it is used once.
  const renommageUtilise = useRef(null);
  const figee = useRef(lectureSeule);
  const rappel = useRef(surModification);
  const description = useRef(idAide);
  const lignes = useRef({});
  const [aide, setAide] = useState(null);
  const aideDe = useRef(null);

  // The checker, once it has come, and the mistake shown: { ligne, message } or null. annonce:
  // what is said of it, once: its line may move afterwards.
  const [verificateur, setVerificateur] = useState(null);
  const verificationDe = useRef(null);
  const reprendre = useRef(null);
  const enReprise = useRef(false);
  const [faute, setFaute] = useState(null); // { ligne, message, estNom }
  const [annonce, setAnnonce] = useState('');

  const voirReference = useRef(onVoirReference);
  const avecReference = onVoirReference !== null;

  // inserer, retirer, decaler: see reference/pose.mjs.
  useImperativeHandle(
    ref,
    () => ({
      focus: () => vue.current?.focus(),
      inserer: (preparer) => poser(vue.current, preparer, { fichiers: liste.split('\n') }),
      retirer: () => retirer(vue.current),
      decaler: (hauteur) => vue.current && decaler(vue.current, hauteur),
    }),
    [liste],
  );

  useEffect(() => {
    rappel.current = surModification;
    lignes.current = { surLigne, surObserveeDeplacee };
    voirReference.current = onVoirReference;
    const voir = avecReference ? (cible) => voirReference.current(cible) : null;
    aideDe.current = (nom) => aidePour(nom, fichiers, lectureSeule, voir, aide);
    verificationDe.current = (nom) => verificationPour(nom, fichiers, verificateur);
    reprendre.current = verificateur?.reprendre;
  });

  useEffect(() => {
    const view = new EditorView({ parent: hote.current });
    vue.current = view;
    const cartes = etats.current;
    return () => {
      view.destroy();
      vue.current = null;
      courant.current = null;
      cartes.clear();
    };
  }, []);

  // The scale of the presentation mode changes the size of the text through a CSS
  // variable, which CodeMirror does not see when no panel changes size: its heights of
  // lines, and so its gutter, are measured again.
  useEffect(() => {
    vue.current?.requestMeasure();
  }, [echelle]);

  const nouvelEtat = (nom, contenu) =>
    etatPour({
      nom,
      contenu,
      figee: figee.current,
      aide: aideDe.current(nom),
      verification: verificationDe.current(nom),
      idAide: description.current,
      surChangement: (texte) => rappel.current(texte),
      lignes: {
        surCurseur: (ligne) => lignes.current.surLigne?.(ligne),
        surDeplacee: (ligne) => lignes.current.surObserveeDeplacee?.(ligne),
      },
    });

  // Show the file, or follow a change of its text that comes from outside
  // (read-only tab following the writer). The text of an editable editor is
  // never replaced: what the user typed is the newest, and the controller
  // already holds it. `figee` is updated by the effect below, after this one,
  // so that a project becoming editable together with a new text still takes it.
  const { nom, contenu } = fichier;
  useEffect(() => {
    const view = vue.current;
    if (!view) return;
    const cartes = etats.current;
    if (courant.current !== nom) {
      const ancien = courant.current;
      if (ancien !== null) {
        cartes.set(ancien, view.state);
        // A renamed file keeps its state, and so its undo history.
        if (
          renommage &&
          renommage !== renommageUtilise.current &&
          renommage.de === ancien &&
          renommage.vers === nom
        ) {
          cartes.set(nom, view.state);
        }
      }
      renommageUtilise.current = renommage;
      const garde = cartes.get(nom);
      let etat = null;
      if (garde && garde.doc.toString() === contenu) {
        etat = garde.update({
          effects: [
            reglageLecture.reconfigure(lecture(figee.current)),
            reglageLangage.reconfigure(langage(nom)),
            // This state may be older than the help, and than the checker.
            reglageAide.reconfigure(aideDe.current(nom)),
            reglageVerification.reconfigure(verificationDe.current(nom)),
          ],
        }).state;
      }
      courant.current = nom;
      view.setState(etat ?? nouvelEtat(nom, contenu));
    } else if (figee.current && contenu !== view.state.doc.toString()) {
      cartes.delete(nom);
      const etat = nouvelEtat(nom, contenu);
      // The mistake shown goes to it, neither hidden for a moment nor told again.
      const avecFaute = reprendre.current?.(view.state, etat) ?? null;
      enReprise.current = avecFaute !== null;
      view.setState(avecFaute ?? etat);
      enReprise.current = false;
    }
    // A deleted file takes its history with it.
    const presents = new Set(liste.split('\n'));
    for (const cle of [...cartes.keys()]) {
      if (cle !== nom && !presents.has(cle)) cartes.delete(cle);
    }
  }, [nom, contenu, liste, renommage]);

  // The cursor of main.py when it shows, and the mark of the observed line. After the effect
  // that shows the file.
  useEffect(() => {
    const view = vue.current;
    if (!view || nom !== FICHIER_PRINCIPAL) return;
    lignes.current.surLigne?.(ligneCourante(view.state));
  }, [nom]);
  useEffect(() => {
    const view = vue.current;
    if (!view || nom !== FICHIER_PRINCIPAL || ligneMarquee(view.state) === observee) return;
    view.dispatch({ effects: poserObservee.of(observee) });
  }, [observee, nom, contenu]);

  // The next line of a step by step, brought into view at each stop.
  const ligneProchaine = prochaine?.ligne ?? null;
  const arret = prochaine?.variables;
  useEffect(() => {
    const view = vue.current;
    if (!view || nom !== FICHIER_PRINCIPAL) return;
    // Nothing to show nor to take away: no transaction. This effect also runs after a change of
    // the text, and there Firefox lost the text that had just been put (page.fill() in e2e/).
    if (ligneProchaine === null && !aProchaine(view.state)) return;
    const effects = [poserProchaine.of(ligneProchaine)];
    if (ligneProchaine && ligneProchaine <= view.state.doc.lines) {
      const { from } = view.state.doc.line(ligneProchaine);
      // Above « Erreur ligne N », which lies over the end of the code.
      effects.push(EditorView.scrollIntoView(from, { yMargin: 44 }));
    }
    view.dispatch({ effects });
  }, [ligneProchaine, arret, nom, contenu]);

  useEffect(() => {
    figee.current = lectureSeule;
    vue.current?.dispatch({ effects: reglageLecture.reconfigure(lecture(lectureSeule)) });
  }, [lectureSeule]);

  // The help and the checker come at any time.
  useEffect(() => {
    const view = vue.current;
    return apresLecture(view, () =>
      view.dispatch({ effects: reglageAide.reconfigure(aideDe.current(courant.current)) }),
    );
  }, [aide, lectureSeule, liste]);

  // Its files are those of now: also when this page takes over a project that another one was
  // writing. When the help comes after a failure, the names may come too.
  useEffect(() => {
    if (!verificateur) return;
    const view = vue.current;
    return apresLecture(view, () =>
      view.dispatch({
        effects: reglageVerification.reconfigure(verificationDe.current(courant.current)),
      }),
    );
  }, [verificateur, aide, lectureSeule, liste]);

  // Without the network nothing is checked and nothing is said: another try when it is back.
  useEffect(() => {
    if (!verifiee) return;
    let charge = null;
    let fini = false;
    const surFaute = (montree, nouvelle) => {
      if (!montree) {
        // The old state goes, the new one gives its mistake at once.
        if (enReprise.current) return;
        setFaute(null);
        setAnnonce('');
        return;
      }
      const { ligne } = montree;
      const message = messageDe(montree);
      const unNom = estNom(montree);
      setFaute((f) =>
        f?.ligne === ligne && f.message === message ? f : { ligne, message, estNom: unNom },
      );
      const { annonce: erreur, nomAnnonce } = TEXTES.verification;
      if (nouvelle && !enReprise.current) setAnnonce((unNom ? nomAnnonce : erreur)(ligne, message));
    };
    const charger = () =>
      import('../verification/client.mjs').then(
        ({ creerVerification }) => {
          if (fini || charge) return;
          charge = creerVerification({ surFaute });
          setVerificateur(charge);
        },
        () => {},
      );
    const surRetour = () => (charge ? charge.reessayer() : charger());
    charger();
    window.addEventListener('online', surRetour);
    return () => {
      fini = true;
      window.removeEventListener('online', surRetour);
    };
  }, [verifiee]);

  // The button has just come, maybe over what is being written.
  const avecFaute = faute !== null;
  useEffect(() => {
    if (avecFaute && vue.current.hasFocus) degager(vue.current);
  }, [avecFaute]);

  function chargerAide() {
    if (aide) return;
    // The help is a function: React would call it.
    chargeurAide.charger().then((chargee) => chargee && setAide(() => chargee));
  }

  // Again when the network is back, or when the code gets the focus, if it failed:
  // never while typing.
  const demanderAide = useEffectEvent(chargerAide);
  useEffect(() => {
    demanderAide();
    const surRetour = () => demanderAide();
    window.addEventListener('online', surRetour);
    return () => window.removeEventListener('online', surRetour);
  }, []);

  const jeton = erreur?.jeton;
  const ligneErr = erreur?.ligne;
  const fichierErr = erreur?.fichier;
  useEffect(() => {
    const view = vue.current;
    if (!view) return;
    const doc = view.state.doc;
    const { ligne, placer } = ligneAMarquer(
      { fichier: fichierErr, ligne: ligneErr, jeton },
      nom,
      doc.lines,
      jetonPlace.current,
    );
    const effects = [poserLigne.of(ligne)];
    let selection;
    if (ligne && placer) {
      jetonPlace.current = jeton;
      selection = { anchor: doc.line(ligne).from };
      effects.push(EditorView.scrollIntoView(selection.anchor, { y: 'center' }));
    }
    view.dispatch({ effects, selection });
  }, [jeton, ligneErr, fichierErr, nom]);

  return (
    <div
      className="code-conteneur"
      onKeyDownCapture={(e) => {
        if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) setTabule(e.key === 'Tab');
      }}
      onFocus={chargerAide}
      onBlur={() => setTabule(false)}
    >
      <div className="code" ref={hote} role="group" aria-label={TEXTES.zoneDeCode(nom)} />
      <div className="code-bas">
        <p id={idAide} className={tabule ? 'code-aide code-aide-visible' : 'code-aide'}>
          {lectureSeule ? TEXTES.aideCodeLectureSeule : TEXTES.aideSortieCode(RACCOURCI_SORTIE)}
        </p>
        {faute && (
          <button
            type="button"
            className={faute.estNom ? 'code-erreur cm-nom' : 'code-erreur'}
            aria-description={faute.message}
            onClick={() => verificateur.allerALaFaute(vue.current)}
          >
            {TEXTES.verification[faute.estNom ? 'nomLigne' : 'ligne'](faute.ligne)}
          </button>
        )}
      </div>
      {/* Always there: a live region added with its text is not announced. */}
      {verifiee && (
        <p className="sr-seul" role="status">
          {annonce}
        </p>
      )}
    </div>
  );
}
