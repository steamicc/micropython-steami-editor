// The mistake of the program in CodeMirror: its line underlined, its cause on a red
// background, its mark beside the line number and its message. Without a mistake, a name that
// nothing gives, in orange. Loaded apart, after the editor (client.mjs).
//
// verification({ verifier, ecouterPret, surFaute }) -> the extension of a .py file, which also
//   needs projetOuvert (code/noms.mjs). verifier, ecouterPret: those of controle.mjs; surFaute(faute | null, nouvelle): at each change of the mistake shown,
//   also when it only follows the text; nouvelle: it is another one than before.
// allerALaFaute(view): the cursor on its line, with its message.
// reprendre(ancien, nouveau): the state nouveau, of the same file with another text, with the
//   mistake shown in ancien; null when there is none to take.
import { undoDepth } from '@codemirror/commands';
import { Prec, RangeSet, StateEffect, StateField, findClusterBreak } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  GutterMarker,
  ViewPlugin,
  gutterLineClass,
  keymap,
  showTooltip,
} from '@codemirror/view';
import { ECART, aideOuverte, element, listeOuverte, placerBulles } from '../code/bulles.mjs';
import { apresLecture } from '../code/curseur.mjs';
import { aideNom, projetOuvert } from '../code/noms.mjs';
import { deplacer } from '../code/remplacement.mjs';
import { lire } from './lecture.mjs';
import { messageDe } from './message.mjs';

export const PAUSE_COURTE_MS = 500;
export const PAUSE_LONGUE_MS = 3000;
// Beyond, a check would take seconds.
const LONGUEUR_MAX = 200_000;
const ATTENTE_SURVOL_MS = 300;
// Of the unknown names of a program, those among which one is shown.
const NOMS_MAX = 20;

// ---- Which mistake to show.

const HORS_DE_PLACE = /^hors/; // horsFonction, horsBoucle

// The same one, for the student: writing more on its line may move it a little.
const estNom = (faute) => faute?.cause === 'nomInconnu';
const meme = (une, autre) =>
  une?.cause === autre?.cause &&
  une?.ligne === autre?.ligne &&
  (!estNom(une) || une.detail === autre.detail);

// Whether the mistake shown may still be there, though the check gives another one, which is
// being written: MicroPython stops at the first it meets.
function peutEtreCachee(montree, faute) {
  // The names are looked for in a program that MicroPython takes.
  if (estNom(faute)) return false;
  if (estNom(montree)) return true;
  // The curly quotes are looked for before anything else.
  if (montree.cause === 'guillemetCourbe') return false;
  if (faute.cause === 'guillemetCourbe') return true;
  // The words out of their place, once the rest is right.
  const horsDePlace = HORS_DE_PLACE.test(montree.cause);
  if (horsDePlace !== HORS_DE_PLACE.test(faute.cause)) return horsDePlace;
  if (faute.ligne === montree.ligne || faute.ligneMoteur < montree.ligneMoteur) return true;
  return faute.ligneMoteur === montree.ligneMoteur && faute.cause === 'autre';
}

// montree: the mistake shown until now, or null, followed in the text; reponse: the one of
// the checker, null without checker; inactifMs: since the last key or move of the cursor.
// A mistake shown stays until it is fixed; a mistake being written waits for the long pause.
export function aMontrer({ montree, reponse, inactifMs }) {
  if (!reponse?.faute) return null;
  const { faute, enCours } = reponse;
  if (!enCours || meme(montree, faute) || inactifMs >= PAUSE_LONGUE_MS) return faute;
  return montree && peutEtreCachee(montree, faute) ? montree : null;
}

// The first unknown names that the help is sure of, with what it says of them.
export function nomsSurs(noms, aider) {
  const surs = [];
  for (const n of noms) {
    const aide = aider(n);
    if (aide) surs.push({ ...n, ...aide });
    if (surs.length === NOMS_MAX) break;
  }
  return surs;
}

// Among these unknown names, the one to show: the first one, or the one shown until now while
// it is still unknown, though another one comes above it.
export function nomAMontrer(noms, montree) {
  const deja = estNom(montree) ? montree : null;
  return (
    noms.find(({ nom, de }) => nom === deja?.detail && de === deja.de) ??
    noms.find(({ nom }) => nom === deja?.detail) ??
    noms[0] ??
    null
  );
}

// ---- In the state.

export const poserFaute = StateEffect.define(); // the mistake to show, or null
const reglerMessage = StateEffect.define(); // { survol, ferme, demande }, some of them

// The mistake after a change of the text; null when what is at fault was deleted. A missing
// sign (de === a) stays behind the character before it.
function suivre(faute, { changes, startState, newDoc }) {
  const manque = faute.de === faute.a;
  const de = changes.mapPos(faute.de, manque ? -1 : 1);
  const a = manque ? de : changes.mapPos(faute.a, -1);
  if (!manque && a <= de) return null;
  const lignes = startState.doc.lines;
  const moteur = faute.ligneMoteur && startState.doc.line(Math.min(faute.ligneMoteur, lignes)).from;
  return {
    ...faute,
    de,
    a,
    ligne: newDoc.lineAt(de).number,
    ligneMoteur: moteur === null ? null : newDoc.lineAt(changes.mapPos(moteur, 1)).number,
  };
}

// The exact place of the cause, on its line: the character before a missing sign. null:
// there is none on its line.
export function causeDe(doc, faute) {
  if (!faute) return null;
  const { de, a } = faute;
  const { from, to, text } = doc.lineAt(de);
  if (de < a) return { de, a: Math.min(a, to) };
  const avant = from + findClusterBreak(text, de - from, false);
  return avant < de ? { de: avant, a: de } : null;
}

// What to underline: the text of the line, without its indentation nor its comment, but
// with the cause, which may be the spaces at the start. null: an empty line.
export function ligneFautive(doc, faute) {
  if (!faute) return null;
  const { from, text } = doc.lineAt(faute.de);
  const cause = causeDe(doc, faute);
  const debut = from + text.search(/\S|$/);
  const fin = from + (lire(text).jetons.at(-1)?.a ?? text.trimEnd().length);
  const de = Math.min(debut, cause?.de ?? debut);
  const a = Math.max(fin, cause?.a ?? fin);
  return de < a ? { de, a } : null;
}

// survol: the pointer is on the mistake, or on its message; ferme: Escape closed the
// message, until the cursor leaves the line; demande: asked for with the button or the mark,
// it comes before the help on the parameters, until the cursor moves or the text changes.
const RIEN = { faute: null, survol: false, ferme: false, demande: false, bulle: null };
const cedeALAide = (etat, demande) => (demande ? listeOuverte(etat) : aideOuverte(etat));
const etatFaute = StateField.define({
  create: () => RIEN,
  update(valeur, tr) {
    let { faute, survol, ferme, demande } = valeur;
    if (tr.docChanged || !tr.newSelection.eq(tr.startState.selection)) demande = false;
    if (faute && tr.docChanged) faute = suivre(faute, tr);
    for (const e of tr.effects) {
      if (e.is(poserFaute)) {
        if (!meme(faute, e.value)) survol = ferme = false;
        faute = e.value;
      }
      if (e.is(reglerMessage))
        ({ survol, ferme, demande } = { survol, ferme, demande, ...e.value });
    }
    if (!faute) return RIEN;
    const { head } = tr.state.selection.main;
    const surSaLigne = tr.state.doc.lineAt(head).number === faute.ligne;
    ferme &&= surSaLigne;
    // The help comes first.
    const montre = survol || (surSaLigne && !ferme && !cedeALAide(tr.state, demande));
    const pos = causeDe(tr.state.doc, faute)?.de ?? faute.de;
    let bulle = null;
    if (montre) bulle = valeur.bulle?.pos === pos ? valeur.bulle : { pos, create: creerMessage };
    return { faute, survol, ferme, demande, bulle };
  },
});

export const fauteMontree = (etat) => etat.field(etatFaute, false)?.faute ?? null;

export function reprendre(ancien, nouveau) {
  const montree = fauteMontree(ancien);
  const faute = montree && deplacer(montree, ancien.doc, nouveau.doc);
  return faute && nouveau.update({ effects: poserFaute.of(faute) }).state;
}

// ---- On the screen.

const souligne = Decoration.mark({ class: 'cm-faute' });
const rouge = Decoration.mark({ class: 'cm-cause' });
const decorer = (marque, lieu) =>
  lieu ? Decoration.set(marque.range(lieu.de, lieu.a)) : Decoration.none;
// An unknown name has other colours, and another mark.
const soulignePale = Decoration.mark({ class: 'cm-faute cm-nom' });
const orange = Decoration.mark({ class: 'cm-cause cm-nom' });
class Marque extends GutterMarker {
  constructor(classe) {
    super();
    this.elementClass = classe;
  }
}
const marque = new Marque('cm-marque-faute');
const marqueNom = new Marque('cm-marque-faute cm-nom');

function creerMessage(view) {
  const texte = element('p');
  const dom = element('div', 'bulle-faute', texte);
  function peindre() {
    const { faute, survol, demande } = view.state.field(etatFaute);
    // Not for a code that nobody writes in, nor over the help.
    dom.hidden = view.hasFocus ? cedeALAide(view.state, demande) : !survol;
    dom.classList.toggle('bulle-nom', estNom(faute));
    const message = faute ? messageDe(faute) : '';
    if (texte.textContent !== message) texte.textContent = message;
  }
  peindre();
  // The pointer may go to the message without closing it.
  dom.addEventListener('pointerenter', () => view.plugin(survoler)?.viser(true));
  dom.addEventListener('pointerleave', () => view.plugin(survoler)?.viser(false));
  return {
    dom,
    offset: ECART,
    update: peindre,
    // Under its line, also when the mistake is out of the view on the side.
    getCoords(pos) {
      const place = view.coordsAtPos(pos);
      if (!place) return null;
      const zone = view.contentDOM.getBoundingClientRect();
      const vue = view.scrollDOM.getBoundingClientRect();
      const debut = Math.max(zone.left, vue.left);
      const left = Math.min(Math.max(place.left, debut), vue.right);
      // The whole height of the line: the underline goes lower than its letters.
      const bloc = view.lineBlockAt(pos);
      return {
        left,
        right: left,
        top: view.documentTop + bloc.top,
        bottom: view.documentTop + bloc.bottom,
      };
    },
  };
}

// The mistake and its display, without the checks.
export const signaler = [
  etatFaute,
  showTooltip.from(etatFaute, ({ bulle }) => bulle),
  // Around the colours of the words, in one piece: the wave is not cut.
  EditorView.outerDecorations.compute([etatFaute], (etat) =>
    decorer(
      estNom(fauteMontree(etat)) ? soulignePale : souligne,
      ligneFautive(etat.doc, fauteMontree(etat)),
    ),
  ),
  EditorView.decorations.compute([etatFaute], (etat) =>
    decorer(estNom(fauteMontree(etat)) ? orange : rouge, causeDe(etat.doc, fauteMontree(etat))),
  ),
  gutterLineClass.compute([etatFaute], (etat) => {
    const faute = fauteMontree(etat);
    if (!faute) return RangeSet.empty;
    return RangeSet.of((estNom(faute) ? marqueNom : marque).range(etat.doc.line(faute.ligne).from));
  }),
];

// ---- The pointer.

const SOUS_LE_POINTEUR = '.cm-faute, .cm-marque-faute';

const survoler = ViewPlugin.define((view) => {
  let vise = false;
  let minuterie;
  let annuler = () => {};
  const arreter = () => {
    clearTimeout(minuterie);
    annuler();
  };
  function viser(dessus) {
    if (dessus === vise) return;
    vise = dessus;
    arreter();
    minuterie = setTimeout(() => {
      annuler = apresLecture(view, () => {
        if (!fauteMontree(view.state)) return;
        view.dispatch({ effects: reglerMessage.of({ survol: dessus }) });
      });
    }, ATTENTE_SURVOL_MS);
  }
  const ecoutes = {
    pointerover(e) {
      // A finger does not hover: it puts the cursor on the line.
      if (e.pointerType === 'mouse') viser(e.target.closest(SOUS_LE_POINTEUR) !== null);
    },
    pointerleave: () => viser(false),
    click(e) {
      if (e.target.closest('.cm-marque-faute')) allerALaFaute(view);
    },
  };
  // Not domEventHandlers: the line numbers are out of the content.
  for (const [type, agir] of Object.entries(ecoutes)) view.dom.addEventListener(type, agir);
  return {
    viser,
    destroy() {
      arreter();
      for (const [type, agir] of Object.entries(ecoutes)) view.dom.removeEventListener(type, agir);
    },
  };
});

// Not taken: Escape also closes a selection, and starts the way out of the code.
const fermer = Prec.high(
  keymap.of([
    {
      key: 'Escape',
      run(view) {
        const { bulle } = view.state.field(etatFaute);
        if (bulle)
          view.dispatch({
            effects: reglerMessage.of({ survol: false, ferme: true, demande: false }),
          });
        return false;
      },
    },
  ]),
);

export function allerALaFaute(view) {
  const faute = fauteMontree(view.state);
  if (!faute) return;
  view.dispatch({
    selection: { anchor: faute.de },
    effects: [
      reglerMessage.of({ ferme: false, demande: true }),
      EditorView.scrollIntoView(faute.de, { y: 'center' }),
    ],
    userEvent: 'select',
  });
  view.focus();
}

// ---- The checks.

class Verifications {
  constructor(view, { verifier, ecouterPret, surFaute }) {
    this.view = view;
    this.verifier = verifier;
    this.surFaute = surFaute;
    // The time of the last key or move of the cursor: maybe just before this came.
    this.derniere = performance.now();
    this.ecrit = undoDepth(view.state) > 0; // something was written here
    this.numero = 0; // of the last request: an older answer is dropped
    this.attendue = false; // a request has no answer yet
    this.reponse = null; // { reponse } that waits for the long pause
    this.minuterie = null;
    this.annuler = () => {};
    this.surRetour = () => this.planifier(PAUSE_COURTE_MS);
    window.addEventListener('online', this.surRetour);
    this.quitterPret = ecouterPret(this.surRetour);
    // The state of a file shown again still has its mistake.
    const faute = fauteMontree(view.state);
    if (faute) surFaute(faute, true);
    this.planifier(this.ecrit ? PAUSE_COURTE_MS : 0);
  }

  update(u) {
    if (u.docChanged) {
      this.ecrit = true;
      this.derniere = performance.now();
      this.planifier(PAUSE_COURTE_MS);
    } else if (u.selectionSet && this.ecrit && (this.attendue || this.reponse)) {
      // The cursor may have left the line being written.
      this.derniere = performance.now();
      this.planifier(PAUSE_COURTE_MS);
    } else if ([aideNom, projetOuvert].some((f) => u.startState.facet(f) !== u.state.facet(f))) {
      // The help has come, or the files of the project have changed.
      this.planifier(PAUSE_COURTE_MS);
    }
    const avant = fauteMontree(u.startState);
    const faute = fauteMontree(u.state);
    if (faute === avant) return;
    const posee = u.transactions.some((tr) => tr.effects.some((e) => e.is(poserFaute)));
    const nouvelle = posee && !(meme(avant, faute) && avant.detail === faute.detail);
    this.surFaute(faute, nouvelle);
  }

  // Forgets what is under way.
  arreter() {
    this.numero += 1;
    this.attendue = false;
    this.reponse = null;
    clearTimeout(this.minuterie);
    this.annuler();
  }

  planifier(delai) {
    this.arreter();
    this.minuterie = setTimeout(() => this.demander(), delai);
  }

  async demander() {
    const { doc, selection } = this.view.state;
    const numero = this.numero;
    let reponse = null;
    if (doc.length <= LONGUEUR_MAX) {
      this.attendue = true;
      // Nothing written yet: no mistake is being written.
      reponse = await this.verifier({
        ...this.view.state.facet(projetOuvert),
        contenu: doc.toString(),
        curseur: this.ecrit ? selection.main.head : null,
      });
    }
    if (numero !== this.numero) return;
    if (reponse?.faute === null) reponse = this.avecNom(reponse.noms);
    this.attendue = false;
    this.reponse = { reponse };
    this.decider();
  }

  // MicroPython takes the program: is there a name that nothing gives? Without the help, nothing
  // is said of it: it comes soon.
  avecNom(noms) {
    const { state } = this.view;
    const aider = state.facet(aideNom);
    if (!aider) return { faute: null, enCours: false };
    const surs = nomsSurs(noms, (n) => aider(state, n));
    const trouve = nomAMontrer(surs, fauteMontree(state));
    if (!trouve) return { faute: null, enCours: false };
    const { nom, de, a, aide, proposition, objet = null } = trouve;
    const ligne = state.doc.lineAt(de).number;
    const enCours = this.ecrit && state.doc.lineAt(state.selection.main.head).number === ligne;
    const faute = { cause: 'nomInconnu', detail: nom, aide, proposition, objet, de, a, ligne };
    return { faute: { ...faute, ligneMoteur: null }, enCours };
  }

  decider() {
    this.annuler = apresLecture(this.view, () => {
      const { reponse } = this.reponse;
      const montree = fauteMontree(this.view.state);
      const inactifMs = performance.now() - this.derniere;
      const faute = aMontrer({ montree, reponse, inactifMs });
      const attend = faute !== (reponse?.faute ?? null);
      if (!attend) this.reponse = null;
      else this.minuterie = setTimeout(() => this.decider(), PAUSE_LONGUE_MS - inactifMs);
      if (!identiques(faute, montree)) this.view.dispatch({ effects: poserFaute.of(faute) });
    });
  }

  destroy() {
    this.arreter();
    window.removeEventListener('online', this.surRetour);
    this.quitterPret();
    this.surFaute(null, false);
  }
}

const identiques = (une, autre) =>
  une === autre ||
  (une && autre && Object.keys(une).every((cle) => une[cle] === autre[cle])) === true;

export const verification = (options) => [
  placerBulles(),
  signaler,
  survoler,
  fermer,
  ViewPlugin.define((view) => new Verifications(view, options)),
];
