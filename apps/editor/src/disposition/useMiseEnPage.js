// The layout of the page (miseEnPage.mjs) wired to React: its state, its storage, the
// shortcuts and the focus.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { idBascule } from './Bandeau.jsx';
import * as regles from './miseEnPage.mjs';
import { ecrirePreferences, lirePreferences } from './preferences.mjs';
import { useLibres } from './useLibres.js';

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

// Where the focus goes in a side panel opened over the code: its tab, its first
// button or its link.
const SELECTEUR_ENTREE = '[role="tab"][aria-selected="true"], button:not(:disabled), a[href]';

// The functions of miseEnPage.mjs that the page calls, without the state.
const ACTIONS = [
  'agrandir',
  'basculer',
  'changerTailles',
  'choisirBas',
  'choisirCible',
  'choisirGauche',
  'degagerCode',
  'donnerFocus',
  'fermerDessus',
  'lancer',
  'montrer',
  'montrerConsole',
  'montrerEntree',
  'rendreFocus',
];

// Gives what to draw (prefs and vueDe), the functions above, and:
// - avecDroite: the simulator has its place on the right of the code;
// - racine: the ref of the container that listens to the shortcuts;
// - refDessus: the ref of the panel over the code;
// - surTouche: what that container does of a key;
// - reprendreFocus(): the focus dropped on <body> goes back to that container;
// - focus: for useFocusDemande.
// ongletGauche: see creerMiseEnPage. presentation: the presentation mode, which has its
// own preferences and its own widths; changing it starts the layout again from the set of
// the new mode (the one that is left is already written).
export function useMiseEnPage({ ongletGauche = null, presentation = false } = {}) {
  const libres = useLibres({ presentation });
  const [lues] = useState(() => lirePreferences(undefined, { presentation }));
  const [etat, envoyer] = useReducer(
    (avant, regle) => regle(avant),
    { prefs: lues, libres, ongletGauche },
    regles.creerMiseEnPage,
  );
  // Adjusted during the render that sees the mode or the window change. A new mode
  // replaces the whole state (nothing of the other one: no panel over the code, no
  // enlarged console); ongletGauche only concerns the opening of the page.
  const [modeVu, setModeVu] = useState(presentation);
  if (modeVu !== presentation) {
    setModeVu(presentation);
    const prefsDuMode = lirePreferences(undefined, { presentation });
    envoyer(() => regles.creerMiseEnPage({ prefs: prefsDuMode, libres }));
  } else if (etat.libres.gauche !== libres.gauche || etat.libres.droite !== libres.droite) {
    envoyer((e) => regles.changerLibres(e, libres));
  }
  const actions = useMemo(
    () =>
      Object.fromEntries(
        ACTIONS.map((nom) => [nom, (...args) => envoyer((e) => regles[nom](e, ...args))]),
      ),
    [],
  );
  const { prefs } = etat;
  const ecrites = useRef(lues);
  // The mode the prefs belong to: a change of mode always gives prefs a new identity.
  const modeDesPrefs = useRef(presentation);
  useEffect(() => {
    modeDesPrefs.current = presentation;
  }, [presentation]);
  useEffect(() => {
    if (prefs === ecrites.current) return;
    ecrites.current = prefs;
    ecrirePreferences(prefs, undefined, { presentation: modeDesPrefs.current });
  }, [prefs]);

  const racine = useRef(null);
  const refDessus = useRef(null);
  // Before the first paint: a key pressed as soon as the page shows must reach
  // the container that listens to the shortcuts, not <body>.
  useLayoutEffect(() => {
    racine.current?.focus();
  }, []);
  const reprendreFocus = useCallback(() => {
    const racineEl = racine.current;
    if (racineEl && !racineEl.contains(document.activeElement)) racineEl.focus();
  }, []);
  // Hiding the panel that holds the focus, from its button or with a narrower
  // window, drops it on <body>: take it back.
  const { agrandi, places, visibles, ongletsBas, ongletBas } = regles.vueDe(etat);
  useEffect(() => {
    reprendreFocus();
  }, [prefs, places.gauche, places.droite, agrandi, reprendreFocus]);

  function surTouche(e) {
    // Not the Escape of a field that has its own use for it. In the search, the
    // browser would clear the text.
    if (e.key === 'Escape' && !e.defaultPrevented && regles.echapper(etat) !== etat) {
      e.preventDefault();
      envoyer(regles.echapper);
      return;
    }
    const panneau = panneauDuRaccourci(e);
    if (!panneau) return;
    e.preventDefault();
    actions.basculer(panneau);
  }

  return {
    ...actions,
    prefs,
    agrandi,
    places,
    visibles,
    ongletsBas,
    ongletBas,
    avecDroite: etat.libres.droite,
    focus: etat.focus,
    racine,
    refDessus,
    reprendreFocus,
    surTouche,
  };
}

// Moves the focus where the layout asks, once the new screen is drawn. cibles: what the
// page knows alone, { editeur, apercu, onglet }, functions that move it there.
export function useFocusDemande({ focus, refDessus, reprendreFocus }, cibles) {
  useEffect(() => {
    if (!focus) return;
    const { cible, panneau } = focus;
    if (cible === 'perdu') reprendreFocus();
    else if (cible === 'bascule') document.getElementById(idBascule(panneau))?.focus();
    else if (cible === 'dessus') {
      const zone = refDessus.current;
      (zone?.querySelector(SELECTEUR_ENTREE) ?? zone)?.focus();
    } else cibles[cible]();
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps
}
