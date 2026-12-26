// The lines of main.py that are shown. The observed one (observation/): a mark in the margin,
// which stays with its line while the program is changed, and goes away with it. The next one
// of a step by step: highlighted until the first change of the text.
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

// The number of the next line of the step by step, or null.
export const poserProchaine = StateEffect.define();

const prochaineDansLaMarge = new (class extends GutterMarker {
  elementClass = 'cm-ligne-pas-numero';
})();
const surLaProchaine = Decoration.line({ class: 'cm-ligne-pas' });

// null, or the start of the next line.
const prochaine = StateField.define({
  create: () => null,
  update(position, tr) {
    // Not that of the program that runs any more.
    let suivante = tr.docChanged ? null : position;
    for (const e of tr.effects) {
      if (!e.is(poserProchaine)) continue;
      const n = e.value;
      suivante = n && n <= tr.state.doc.lines ? tr.state.doc.line(n).from : null;
    }
    return suivante;
  },
  provide: (f) => [
    EditorView.decorations.from(f, (position) =>
      position === null ? Decoration.none : Decoration.set(surLaProchaine.range(position)),
    ),
    gutterLineClass.from(f, (position) =>
      position === null ? RangeSet.empty : RangeSet.of(prochaineDansLaMarge.range(position)),
    ),
  ],
});

// Whether a next line is highlighted in this state.
export const aProchaine = (etat) => (etat.field(prochaine, false) ?? null) !== null;

export const extensionObservee = (nom) => (nom === FICHIER_PRINCIPAL ? [champ, prochaine] : []);

// The number of the marked line of this state, or null.
export function ligneMarquee(etat) {
  const position = etat.field(champ, false) ?? null;
  return position === null ? null : etat.doc.lineAt(position).number;
}
