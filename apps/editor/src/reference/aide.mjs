// The help on the code in CodeMirror: the list of the completion, the bubble of the
// parameters, the card on hover. Loaded apart (chargement.mjs).
//
// creerAide(api) -> pour(nom, fichiers, figee, voir) -> extensions: for the file nom of a
//   project that has these files, [{ nom, contenu }]; figee: it is only read; voir(cible): shows a card in the
//   « Référence » tab, cible as fichePour gives it.
import {
  acceptCompletion,
  autocompletion,
  closeCompletion,
  completionKeymap,
  currentCompletions,
  pickedCompletion,
  selectedCompletion,
} from '@codemirror/autocomplete';
import { isolateHistory } from '@codemirror/commands';
import { Facet, MapMode, Prec, StateEffect, StateField } from '@codemirror/state';
import {
  EditorView,
  ViewPlugin,
  closeHoverTooltips,
  hoverTooltip,
  keymap,
  showTooltip,
} from '@codemirror/view';
import {
  ECART,
  bulleOuverte,
  choixOuvert,
  element,
  placeDesBulles,
  placerBulles,
} from '../code/bulles.mjs';
import { aideNom } from '../code/noms.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { completer, dejaEcrit, insertion } from './completion.mjs';
import { apiDuProjet } from './fichiers.mjs';
import { completerApi } from './micropython.mjs';
import { fichePour, morceaux } from './modele.mjs';
import { autresFichiers } from '../nomsInconnus/conseilDuMembre.mjs';
import { conseilDuNom } from '../nomsInconnus/conseilDuNom.mjs';
import { aideParametres, appelsAutour } from './parametres.mjs';
import { ecrite, parenthesesEcrites, saute } from './parenthese.mjs';
import { analyser, analyserTexte, resoudre } from './portee.mjs';
import { sansBouger } from './pose.mjs';
import USAGES from './usages.json';

export { apiValide } from './modele.mjs';

const ATTENTE_SURVOL_MS = 300;

// What is said of the bubbles to a screen reader.
function creerAnnonce() {
  const annonce = element('div', 'bulles-annonce');
  annonce.setAttribute('aria-live', 'polite');
  placeDesBulles().prepend(annonce);
  // The bold of the current parameter: now, not while typing.
  document.fonts.load("500 13px 'JetBrains Mono'").catch(() => {});
  return annonce;
}

// The API as this code sees it: a file of the project hides the module of its name.
const apiDuCode = Facet.define({ combine: ([api]) => api });
const voirFiche = Facet.define({ combine: ([voir]) => voir ?? null });

// ---- The list.

const listeOuverte = (etat) => currentCompletions(etat).length > 0;

function accepter(view, option, de, a) {
  const ecriture = insertion(view.state, option, de, a);
  const { changes, avecImport, selection, ecrite: place, suite } = ecriture;
  const tr = view.state.update({
    changes,
    selection,
    effects: place === null ? [] : ecrite.of(place),
    // Ctrl+Z: what is typed next, then the whole of the choice.
    annotations: [pickedCompletion.of({ ...option, suite }), isolateHistory.of('full')],
    scrollIntoView: true,
    userEvent: 'input.complete',
  });
  const ecrire = () => {
    view.dispatch(tr);
    return tr.changes;
  };
  // An import goes above what is on the screen.
  if (avecImport) sansBouger(view, ecrire);
  else ecrire();
}

// The row that the arrows have reached, of each editor: a choice, also when it is the first.
const choisies = new WeakMap();
const deplacer = (touche) => ({
  ...touche,
  run: (view) => {
    if (!touche.run(view)) return false;
    choisies.set(view, selectedCompletion(view.state));
    return true;
  },
});

// Where a line may end, Enter goes to the next one, unless the student has chosen.
const valider = (entree) => (view) => {
  const option = selectedCompletion(view.state);
  if (!option) return false;
  if (dejaEcrit(view.state, option, { entree: entree && choisies.get(view) !== option })) {
    closeCompletion(view);
    return !entree;
  }
  // Refused when the list has just come under the fingers. Tab must not indent then.
  return acceptCompletion(view) || !entree;
};

// What CodeMirror reads of a result, the one that each letter gives too.
const aAccepter = (resultat) =>
  resultat && {
    ...resultat,
    options: resultat.options.map((o) => ({ ...o, apply: accepter })),
    update: resultat.update && ((...lu) => aAccepter(resultat.update(...lu))),
  };

const origine = ({ module, nom }) =>
  element('span', 'choix-module', nom === null ? TEXTES.codeModule : module);

const completion = () =>
  autocompletion({
    override: [
      (contexte) => aAccepter(completer(contexte.state.facet(apiDuCode), USAGES)(contexte)),
    ],
    // Only what starts with the letters typed: Enter after « x = age » is not range().
    filterStrict: true,
    // After on(|) and color=, the values come as if they had been typed.
    activateOnCompletion: (option) => option.suite,
    icons: false,
    defaultKeymap: false,
    addToOptions: [
      { position: 51, render: (o) => (o.appel ? element('span', 'choix-appel', '()') : null) },
      // Where it comes from: choosing it writes an import.
      { position: 52, render: ({ importe }) => importe && origine(importe) },
      // Shown for the selected option only (style.css), and so part of its name for a
      // screen reader.
      { position: 90, render: (o) => (o.phrase ? element('p', 'aide-phrase', o.phrase) : null) },
    ],
  });

const passerDessus = EditorView.inputHandler.of((view, de, a, texte) => {
  if (texte !== ')' || de !== a || !saute(view.state)) return false;
  view.dispatch({ selection: { anchor: de + 1 }, scrollIntoView: true });
  return true;
});

// CodeMirror hides the list when its word is scrolled away, but keeps it open: Enter would
// write a choice that nobody sees.
const fermerHorsDeVue = ViewPlugin.define((view) => {
  const defiler = () => {
    if (!listeOuverte(view.state)) return;
    const mot = view.coordsAtPos(view.state.selection.main.head);
    const zone = view.scrollDOM.getBoundingClientRect();
    if (!mot || mot.bottom <= zone.top || mot.top >= zone.bottom) closeCompletion(view);
  };
  view.scrollDOM.addEventListener('scroll', defiler, { passive: true });
  return { destroy: () => view.scrollDOM.removeEventListener('scroll', defiler) };
});

// ---- The parameters.

const refuser = StateEffect.define();

function signatureMarquee({ membre, courant }) {
  const code = element('code', 'aide-signature', `${membre.nom}(`);
  morceaux(membre.parametres).forEach(({ texte, parametre }, i) => {
    if (i > 0) code.append(', ');
    code.append(parametre && parametre === courant ? element('strong', '', texte) : texte);
  });
  code.append(')');
  return code;
}

function parametres(annonce) {
  // refusees: the parentheses of the calls whose help Escape closed, until the cursor
  // leaves them. The list has the priority: never both.
  function lire(etat, refusees) {
    const { main } = etat.selection;
    const aide = main.empty ? aideParametres(etat, main.head, etat.facet(apiDuCode)) : null;
    const montree = aide && !refusees.includes(aide.ouvrante) && !listeOuverte(etat);
    return { aide, refusees, bulle: montree ? { pos: aide.debut, above: true, create } : null };
  }

  const champ = StateField.define({
    create: (etat) => lire(etat, []),
    update(valeur, tr) {
      const refus = tr.effects.filter((e) => e.is(refuser)).map((e) => e.value);
      const cache = valeur.aide !== null && !valeur.bulle;
      if (!tr.docChanged && !tr.selection && !tr.reconfigured && refus.length === 0) {
        if (valeur.aide === null || (cache && listeOuverte(tr.state))) return valeur;
        if (valeur.bulle && !listeOuverte(tr.state)) return valeur;
      }
      let refusees = [...valeur.refusees, ...refus]
        .map((p) => tr.changes.mapPos(p, 1, MapMode.TrackAfter))
        .filter((p) => p !== null);
      if (refusees.length > 0) {
        const autour = appelsAutour(tr.state, tr.state.selection.main.head);
        refusees = refusees.filter((p) => autour.some((a) => a.ouvrante === p));
      }
      return lire(tr.state, refusees);
    },
    provide: (f) => showTooltip.from(f, (v) => v.bulle),
  });

  function create(view) {
    const dom = element('div', 'bulle-aide');
    let montree = null;
    let dit = '';
    function peindre() {
      // Not for a code that nobody writes in.
      dom.hidden = !view.hasFocus;
      const { aide } = view.state.field(champ);
      if (!aide || dom.hidden) return;
      const { membre, courant, ouvrante } = aide;
      if (membre !== montree?.membre || courant !== montree.courant) {
        dom.replaceChildren(signatureMarquee(aide));
        if (aide.phrase) dom.append(element('p', 'aide-phrase', aide.phrase));
      }
      const nouveau = montree?.membre.appel !== membre.appel || montree.ouvrante !== ouvrante;
      const parametre = courant ? TEXTES.codeParametre(courant.nom) : '';
      const texte = nouveau ? [membre.appel, parametre].filter(Boolean).join(', ') : parametre;
      if (nouveau || parametre !== dit) annonce.textContent = texte;
      dit = parametre;
      montree = aide;
    }
    peindre();
    return {
      dom,
      offset: ECART,
      update: peindre,
      destroy: () => {
        annonce.textContent = '';
      },
      // From the start of the call to the line of the cursor: above or below, the
      // bubble does not cover what is being written.
      getCoords(pos) {
        const tete = view.coordsAtPos(view.state.selection.main.head);
        const debut = view.coordsAtPos(pos) ?? tete;
        if (!tete) return null;
        const { left, right } = debut;
        return {
          left,
          right,
          top: Math.min(debut.top, tete.top),
          bottom: Math.max(debut.bottom, tete.bottom),
        };
      },
    };
  }

  const fermer = (view) => {
    const { bulle, aide } = view.state.field(champ);
    if (!bulle) return false;
    view.dispatch({ effects: refuser.of(aide.ouvrante) });
    return true;
  };
  return { champ, fermer };
}

// ---- The card on hover.

// trouve: what resoudre() gives, with the module and the class of the name.
function carte(view, { module, classe, membre, nom, phrase }) {
  const signature = element('code', 'aide-signature', membre?.appel ?? nom);
  const dom = element('div', 'bulle-aide', signature);
  if (phrase) dom.append(element('p', 'aide-phrase', phrase));
  const voir = view.state.facet(voirFiche);
  const cible = voir && membre && fichePour(module, classe, membre.nom);
  if (cible) {
    const lien = element('button', 'aide-lien', TEXTES.codeVoirReference);
    lien.type = 'button';
    lien.addEventListener('click', () => {
      view.dispatch({ effects: closeHoverTooltips });
      voir(cible);
    });
    dom.append(lien);
  }
  return dom;
}

// aideMontree(view): the bubble of the parameters is there. Never two bubbles.
const survoler = (aideMontree) =>
  hoverTooltip(
    (view, position) => {
      if (listeOuverte(view.state) || aideMontree(view)) return null;
      const trouve = resoudre(view.state, position, view.state.facet(apiDuCode));
      // A name alone says nothing more than the code.
      if (!trouve || (!trouve.phrase && trouve.membre.appel === trouve.membre.nom)) return null;
      const { de, a } = trouve;
      return { pos: de, end: a, create: () => ({ dom: carte(view, trouve), offset: ECART }) };
    },
    { hoverTime: ATTENTE_SURVOL_MS, hideOnChange: true, hideOn: (tr) => listeOuverte(tr.state) },
  );

export function creerAide(lue) {
  const api = completerApi(lue);
  const { champ, fermer } = parametres(creerAnnonce());
  const aideMontree = (view) => view.hasFocus && Boolean(view.state.field(champ, false)?.bulle);
  const cartes = survoler(aideMontree);
  const ouverte = (etat) =>
    listeOuverte(etat) ||
    Boolean(etat.field(champ, false)?.bulle) ||
    etat.field(cartes.active, false)?.length > 0;
  const survol = [placerBulles(), cartes, bulleOuverte.of(ouverte), choixOuvert.of(listeOuverte)];
  const touches = completionKeymap
    .filter((t) => !['Enter', 'Escape'].includes(t.key))
    .map((t) => (/^(Arrow|Page)/.test(t.key) ? deplacer(t) : t));
  const saisie = [
    survol,
    completion(),
    fermerHorsDeVue,
    parenthesesEcrites,
    passerDessus,
    champ,
    // The parameters come back with the focus, perhaps under a card.
    EditorView.focusChangeEffect.of((_, focus) => (focus ? closeHoverTooltips : null)),
    // Before indentWithTab, which has Tab when the list is closed.
    Prec.highest(
      keymap.of([
        ...touches,
        { key: 'Enter', run: valider(true) },
        { key: 'Tab', run: valider(false) },
        { key: 'Escape', run: (view) => closeCompletion(view) || fermer(view) },
      ]),
    ),
  ];

  return (nom, fichiers, figee, voir) => [
    apiDuCode.of(apiDuProjet(api, fichiers, nom)),
    aideNom.of((etat, trouve) => {
      const lue = analyser(etat);
      // The parser had no time to come to the end of a long program.
      const entiere = lue.arbre.length < lue.texte.length ? analyserTexte(lue.texte) : lue;
      return conseilDuNom(entiere, etat.facet(apiDuCode), trouve, {
        autres: autresFichiers(fichiers, nom),
      });
    }),
    voir ? voirFiche.of(voir) : [],
    figee ? survol : saisie,
  ];
}
