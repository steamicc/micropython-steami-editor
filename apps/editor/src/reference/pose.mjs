// What « Insérer » does in CodeMirror: one change that Ctrl+Z takes back whole, the new
// lines in view and marked for a moment. What to change comes from insertion.mjs.
//
// pose: the extension of the editor.
// poser(view, preparer, options) -> what preparer gives; preparer: preparerInsertion, its
//   card and function given: (texte, curseur, options) -> ...
// retirer(view): takes back what poser has just done.
import { isolateHistory, undo } from '@codemirror/commands';
import { StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin } from '@codemirror/view';

const DUREE_MARQUE = 2400;

const marquer = StateEffect.define(); // [from, ...] of the lines, [] to unmark them
const ligneAjoutee = Decoration.line({ class: 'cm-ligne-ajoutee' });
const marques = StateField.define({
  create: () => Decoration.none,
  update(deco, tr) {
    // Any other change: they are no longer new.
    let suite = tr.docChanged ? Decoration.none : deco;
    for (const e of tr.effects) {
      if (e.is(marquer)) suite = Decoration.set(e.value.map((p) => ligneAjoutee.range(p)));
    }
    return suite;
  },
  provide: (f) => EditorView.decorations.from(f),
});

const effacer = ViewPlugin.define((view) => {
  let minuterie;
  return {
    update(u) {
      if (!u.transactions.some((tr) => tr.effects.some((e) => e.is(marquer)))) return;
      clearTimeout(minuterie);
      if (u.state.field(marques).size === 0) return;
      minuterie = setTimeout(() => view.dispatch({ effects: marquer.of([]) }), DUREE_MARQUE);
    },
    destroy: () => clearTimeout(minuterie),
  };
});

// Where the last insertion left the cursor, while nothing has moved: { curseur, colonne }.
const poserSuite = StateEffect.define();
const suite = StateField.define({
  create: () => null,
  update(valeur, tr) {
    const posee = tr.effects.find((e) => e.is(poserSuite));
    if (posee) return posee.value;
    return tr.docChanged || tr.selection ? null : valeur;
  },
});

export const pose = [marques, effacer, suite];

function lignesAjoutees(doc, changes) {
  const debuts = new Set();
  changes.iterChanges((deA, aA, de, a) => {
    for (let p = de; p <= a;) {
      const ligne = doc.lineAt(p);
      // Not the line that the change only ends in, nor an empty one.
      const touchee = Math.min(a, ligne.to) > Math.max(de, ligne.from);
      if (touchee && ligne.text.trim()) debuts.add(ligne.from);
      p = ligne.to + 1;
    }
  });
  return [...debuts].sort((x, y) => x - y);
}

export function poser(view, preparer, options) {
  const { state } = view;
  const resultat = preparer(state.doc.toString(), state.selection.main.head, {
    ...options,
    colonne: state.field(suite)?.colonne ?? null,
  });
  if (resultat.refus) return resultat;
  const { changements, curseur, colonne } = resultat;
  const changes = state.changes(changements);
  view.dispatch({
    changes,
    selection: { anchor: curseur },
    effects: [
      marquer.of(lignesAjoutees(changes.apply(state.doc), changes)),
      poserSuite.of({ colonne }),
      EditorView.scrollIntoView(curseur, { y: 'nearest', yMargin: 44 }),
    ],
    annotations: isolateHistory.of('full'),
    userEvent: 'input.insertion',
  });
  return resultat;
}

export const retirer = (view) => undo(view);
