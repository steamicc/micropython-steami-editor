// The bubbles over the code, common to the help (reference/aide.mjs) and to the mistakes
// (verification/extension.mjs), which load apart.
import { Facet } from '@codemirror/state';
import { tooltips } from '@codemirror/view';

const MARGE = 4;
// Between a bubble and its line.
export const ECART = { x: 0, y: 4 };

export function element(balise, classe, ...contenu) {
  const el = document.createElement(balise);
  if (classe) el.className = classe;
  el.append(...contenu);
  return el;
}

let place = null;

// The bubbles are out of the panels, which would cut them (on iOS, CodeMirror does
// not use position: fixed). One place for the page.
export function placeDesBulles() {
  if (!place) {
    place = element('div');
    place.id = 'bulles-code';
    document.body.append(place);
  }
  return place;
}

// Not over the tabs above the code, nor under the keyboard of a tablet.
function espace(view) {
  const { clientWidth, clientHeight } = document.documentElement;
  const visible = window.visualViewport;
  return {
    top: Math.max(0, view.dom.getBoundingClientRect().top),
    left: MARGE,
    right: clientWidth - MARGE,
    bottom: Math.min(clientHeight, visible ? visible.offsetTop + visible.height : Infinity) - MARGE,
  };
}

export const placerBulles = () => tooltips({ parent: placeDesBulles(), tooltipSpace: espace });

// Each value: (state) -> whether a bubble of the help is open. It comes before the message
// of a mistake.
export const bulleOuverte = Facet.define();
export const aideOuverte = (etat) => etat.facet(bulleOuverte).some((ouverte) => ouverte(etat));
// The same, for the list of the completion only.
export const choixOuvert = Facet.define();
export const listeOuverte = (etat) => etat.facet(choixOuvert).some((ouverte) => ouverte(etat));
