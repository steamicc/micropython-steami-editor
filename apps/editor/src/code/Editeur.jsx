// CodeMirror 6 editor. One EditorState is kept per file, so that the undo
// history stays specific to each file; a single EditorView shows the active one.
import { useEffect, useRef } from 'react';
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
import { TEXTES } from '../textes/fr.mjs';

// Colors of the mockup.
const COLORATION = HighlightStyle.define([
  { tag: [tags.keyword, tags.controlKeyword, tags.moduleKeyword], color: '#7C3AED' },
  { tag: [tags.string, tags.special(tags.string)], color: '#047857' },
  { tag: [tags.number, tags.bool, tags.null], color: '#B45309' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: '#1D4ED8' },
  { tag: tags.comment, color: '#6B7280' },
]);

// The app shortcuts (Ctrl+B, Ctrl+J, Ctrl+Alt+B) are heard by the container
// around the editor: CodeMirror must not do anything else with them. Handling
// them here only stops its own bindings; the event still bubbles up.
const RACCOURCIS_APPLICATION = Prec.highest(
  keymap.of(['Mod-b', 'Mod-Alt-b', 'Mod-j'].map((key) => ({ key, run: () => true }))),
);

const reglageLecture = new Compartment();
const lecture = (figee) => [EditorState.readOnly.of(figee), EditorView.editable.of(!figee)];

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
  '&': { height: '100%', fontSize: '14px', backgroundColor: '#ffffff', color: '#15171c' },
  '&.cm-focused': { outline: '2px solid #1d4ed8', outlineOffset: '-2px' },
  '.cm-scroller': { fontFamily: "'JetBrains Mono', ui-monospace, monospace", lineHeight: '24px' },
  '.cm-content': { padding: '16px 0' },
  '.cm-gutters': {
    backgroundColor: '#fafbfc',
    color: '#9aa1ad',
    borderRight: '1px solid #eef0f3',
  },
  '.cm-activeLine': { backgroundColor: '#f6f8fc' },
  '.cm-activeLineGutter': { backgroundColor: '#eef3ff', color: '#5b6270' },
  '.cm-ligne-erreur': { backgroundColor: '#fde8e8' },
});

function etatPour(contenu, figee, surChangement) {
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
      python(),
      syntaxHighlighting(COLORATION),
      ligneErreur,
      THEME,
      RACCOURCIS_APPLICATION,
      keymap.of([indentWithTab, ...historyKeymap, ...defaultKeymap]),
      reglageLecture.of(lecture(figee)),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) surChangement(u.state.doc.toString());
      }),
    ],
  });
}

export function Editeur({ fichier, lectureSeule, surModification, ligneEnErreur = null }) {
  const hote = useRef(null);
  const vue = useRef(null);
  const etats = useRef(new Map());
  // Name of the file shown, and last text sent out (to tell an echo of our own
  // edit from a change coming from outside).
  const courant = useRef(null);
  const envoye = useRef(null);
  const figee = useRef(lectureSeule);
  const rappel = useRef(surModification);

  useEffect(() => {
    rappel.current = surModification;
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

  // Show the file, or follow a change of its text that comes from outside
  // (reload, read-only tab following the writer).
  const { nom, contenu } = fichier;
  useEffect(() => {
    const view = vue.current;
    if (!view) return;
    const cartes = etats.current;
    if (courant.current !== nom) {
      if (courant.current !== null) cartes.set(courant.current, view.state);
      const garde = cartes.get(nom);
      let etat = garde && garde.doc.toString() === contenu ? garde : null;
      if (etat) {
        etat = etat.update({ effects: reglageLecture.reconfigure(lecture(figee.current)) }).state;
      } else {
        etat = etatPour(contenu, figee.current, (texte) => {
          envoye.current = texte;
          rappel.current(texte);
        });
      }
      courant.current = nom;
      envoye.current = null;
      view.setState(etat);
    } else if (contenu !== view.state.doc.toString() && contenu !== envoye.current) {
      // Replaces the state, without telling the controller: it knows this text.
      cartes.delete(nom);
      envoye.current = null;
      view.setState(
        etatPour(contenu, figee.current, (texte) => {
          envoye.current = texte;
          rappel.current(texte);
        }),
      );
    }
  }, [nom, contenu]);

  useEffect(() => {
    figee.current = lectureSeule;
    vue.current?.dispatch({ effects: reglageLecture.reconfigure(lecture(lectureSeule)) });
  }, [lectureSeule]);

  useEffect(() => {
    const view = vue.current;
    if (!view) return;
    const doc = view.state.doc;
    const valide = ligneEnErreur && ligneEnErreur >= 1 && ligneEnErreur <= doc.lines;
    view.dispatch({
      effects: [
        poserLigne.of(valide ? ligneEnErreur : null),
        ...(valide
          ? [EditorView.scrollIntoView(doc.line(ligneEnErreur).from, { y: 'center' })]
          : []),
      ],
      selection: valide ? { anchor: doc.line(ligneEnErreur).from } : undefined,
    });
  }, [ligneEnErreur, nom]);

  return <div className="code" ref={hote} role="group" aria-label={TEXTES.zoneDeCode(nom)} />;
}
