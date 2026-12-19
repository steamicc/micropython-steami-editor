// Accepting tone in the list writes tone(|). A student who then types 440) means this
// parenthesis: the cursor goes over it. Only those that the list wrote, while the
// cursor stays in their call. Pure: no DOM.
//
// ecrite: effect, the place of a ) written by the list, its ( just before.
// parenthesesEcrites: the field that remembers them.
// saute(etat) -> boolean: a ) typed here goes over the one that is there.
import { MapMode, StateEffect, StateField } from '@codemirror/state';
import { toutFerme } from './reparer.mjs';

export const ecrite = StateEffect.define({ map: (p, changes) => changes.mapPos(p, 1) });

// [{ ouvrante, fermante }]
export const parenthesesEcrites = StateField.define({
  create: () => [],
  update(valeur, tr) {
    if (!tr.docChanged && !tr.selection && tr.effects.length === 0) return valeur;
    const { head } = tr.state.selection.main;
    const gardees = valeur.map(({ ouvrante, fermante }) => ({
      ouvrante: tr.changes.mapPos(ouvrante, 1, MapMode.TrackAfter),
      fermante: tr.changes.mapPos(fermante, 1, MapMode.TrackAfter),
    }));
    for (const e of tr.effects) {
      if (e.is(ecrite)) gardees.push({ ouvrante: e.value - 1, fermante: e.value });
    }
    return gardees.filter(
      ({ ouvrante, fermante }) =>
        ouvrante !== null && fermante !== null && ouvrante < head && head <= fermante,
    );
  },
});

export function saute(etat) {
  const { main } = etat.selection;
  const ici = etat.field(parenthesesEcrites, false)?.find((p) => p.fermante === main.head);
  // In tone(str(3|), it closes str.
  return Boolean(ici && main.empty && toutFerme(etat.sliceDoc(ici.ouvrante + 1, ici.fermante)));
}
