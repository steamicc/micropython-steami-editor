// The line of main.py that is observed (observation/): a mark in the margin, which stays with
// its line while the program is changed, and goes away with it.
import { RangeSet, StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, GutterMarker, gutterLineClass } from '@codemirror/view';
import { FICHIER_PRINCIPAL } from '../projet/principal.mjs';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';

// The number of the line, or null.
export const poserObservee = StateEffect.define();

const dansLaMarge = new (class extends GutterMarker {
  elementClass = 'cm-ligne-observee-numero';
})();
// The margin of CodeMirror is hidden from assistive technologies: the line tells it too.
const surLaLigne = Decoration.line({
  class: 'cm-ligne-observee',
  attributes: { role: 'group', 'aria-label': T.ligneObservee },
});

// The text of a line without its indentation: what the mark holds on to.
function contenu(ligne) {
  const retrait = /^\s*/.exec(ligne.text)[0].length;
  return { from: ligne.from + (retrait < ligne.length ? retrait : 0), to: ligne.to };
}

// null, or the position of the first character of the marked line.
const champ = StateField.define({
  create: () => null,
  update(position, tr) {
    let suivante = position;
    if (suivante !== null && tr.docChanged) {
      const { from, to } = contenu(tr.startState.doc.lineAt(suivante));
      // Not touchesRange(): it does not tell a change that ends where the text does.
      let efface = false;
      tr.changes.iterChangedRanges((debut, fin) => {
        efface ||= from < to && debut <= from && fin >= to;
      });
      suivante = efface ? null : tr.changes.mapPos(from, 1);
    }
    for (const e of tr.effects) {
      if (!e.is(poserObservee)) continue;
      const n = e.value;
      suivante = n && n <= tr.state.doc.lines ? contenu(tr.state.doc.line(n)).from : null;
    }
    return suivante;
  },
  provide: (f) => [
    EditorView.decorations.from(
      f,
      (position) => (vue) =>
        position === null
          ? Decoration.none
          : Decoration.set(surLaLigne.range(vue.state.doc.lineAt(position).from)),
    ),
    gutterLineClass.compute([f, 'doc'], (etat) => {
      const position = etat.field(f);
      return position === null
        ? RangeSet.empty
        : RangeSet.of(dansLaMarge.range(etat.doc.lineAt(position).from));
    }),
  ],
});

export const extensionObservee = (nom) => (nom === FICHIER_PRINCIPAL ? champ : []);

// The number of the marked line of this state, or null.
export function ligneMarquee(etat) {
  const position = etat.field(champ, false) ?? null;
  return position === null ? null : etat.doc.lineAt(position).number;
}
