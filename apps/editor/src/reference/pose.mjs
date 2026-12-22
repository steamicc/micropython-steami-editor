// What « Insérer » does in CodeMirror: one change that Ctrl+Z takes back whole, the new
// lines in view and marked for a moment. What to change comes from insertion.mjs.
//
// pose: the extension of the editor.
// poser(view, preparer, options) -> what preparer gives; preparer: preparerInsertion, its
//   card and function given: (texte, curseur, options) -> ...
// retirer(view): takes back what poser has just done.
// sansBouger(view, changer): changer() changes the code and gives the ChangeSet; the page
//   does not jump.
// decaler(view, hauteur): the code has just moved down by this height (up when negative):
//   scrolls it back, as far as it can.
import { isolateHistory, undo } from '@codemirror/commands';
import { StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin } from '@codemirror/view';

const DUREE_MARQUE = 2400;
const INSERTION = 'input.insertion';
const MARGE = 22; // one line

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

// The cursor is at the start of the file because nobody has placed it: what is inserted
// or taken back does not count.
const jamaisPlace = StateField.define({
  create: () => true,
  update: (jamais, tr) =>
    jamais &&
    (!(tr.docChanged || tr.selection) ||
      tr.isUserEvent(INSERTION) ||
      tr.isUserEvent('undo') ||
      tr.isUserEvent('redo')),
});

export const pose = [marques, effacer, suite, jamaisPlace];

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

// Does a change that also shows or hides the message above the code: the first line in
// view stays where it is on the screen, unless the cursor would be hidden.
export function sansBouger(view, changer) {
  const { scrollDOM } = view;
  const { top } = scrollDOM.getBoundingClientRect();
  const { from } = view.lineBlockAtHeight(top + 1 - view.documentTop);
  const avant = view.coordsAtPos(from)?.top;
  const changes = changer();
  // After what CodeMirror does in this frame, the message being there.
  requestAnimationFrame(() => {
    if (!view.dom.isConnected || changes.newLength !== view.state.doc.length) return;
    const apres = view.coordsAtPos(changes.mapPos(from, 1))?.top;
    if (avant === undefined || apres === undefined) return;
    scrollDOM.scrollTop += apres - avant;
    const curseur = view.coordsAtPos(view.state.selection.main.head);
    const zone = scrollDOM.getBoundingClientRect();
    if (!curseur) return;
    // Without the scrollbar.
    const bas = zone.top + scrollDOM.clientHeight;
    if (curseur.bottom > bas + 1) scrollDOM.scrollTop += curseur.bottom + MARGE - bas;
    else if (curseur.top < zone.top) scrollDOM.scrollTop -= zone.top - curseur.top;
  });
}

export function poser(view, preparer, options) {
  const { state } = view;
  const resultat = preparer(state.doc.toString(), state.selection.main.head, {
    ...options,
    colonne: state.field(suite)?.colonne ?? null,
    // After an insertion, the next one goes below it.
    jamaisPlace: state.field(jamaisPlace) && !state.field(suite),
  });
  if (resultat.refus) return resultat;
  const { changements, curseur, colonne } = resultat;
  const changes = state.changes(changements);
  const nouvelles = lignesAjoutees(changes.apply(state.doc), changes);
  sansBouger(view, () => {
    view.dispatch({
      changes,
      selection: { anchor: curseur },
      effects: [
        marquer.of(nouvelles),
        poserSuite.of({ colonne }),
        EditorView.scrollIntoView(curseur, { y: 'nearest', yMargin: 44 }),
      ],
      annotations: isolateHistory.of('full'),
      userEvent: INSERTION,
    });
    return changes;
  });
  return resultat;
}

export function retirer(view) {
  sansBouger(view, () => {
    let changes = view.state.changes();
    undo({
      state: view.state,
      dispatch(tr) {
        changes = tr.changes;
        view.dispatch(tr);
      },
    });
    return changes;
  });
}

export function decaler(view, hauteur) {
  view.scrollDOM.scrollTop += hauteur;
}
