import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EditorState } from '@codemirror/state';
import { showTooltip } from '@codemirror/view';
import { bulleOuverte } from '../code/bulles.mjs';
import {
  PAUSE_LONGUE_MS,
  aMontrer,
  causeDe,
  fauteMontree,
  nomAMontrer,
  nomsSurs,
  poserFaute,
  reprendre,
  ligneFautive,
  signaler,
} from './extension.mjs';

const faute = (cause, ligne, plus) => ({
  cause,
  detail: null,
  de: 0,
  a: 1,
  ligne,
  ligneMoteur: ligne,
  ...plus,
});
const lue = (f, enCours = false) => ({ faute: f, enCours });
const montrer = (montree, reponse, inactifMs = 500) => aMontrer({ montree, reponse, inactifMs });

test('aMontrer: the mistake found, or nothing', () => {
  const f = faute('ouvert', 2);
  assert.equal(montrer(null, lue(f)), f);
  assert.equal(montrer(f, lue(null)), null);
  // No checker for this text: nobody knows whether it is still there.
  assert.equal(montrer(f, null), null);
});

test('aMontrer: a mistake being written waits for the long pause', () => {
  const f = faute('blocVideFin', 2);
  assert.equal(montrer(null, lue(f, true), PAUSE_LONGUE_MS - 1), null);
  assert.equal(montrer(null, lue(f, true), PAUSE_LONGUE_MS), f);
});

test('aMontrer: a mistake shown stays when the cursor comes back to its line', () => {
  const montree = faute('deuxPoints', 2, { de: 8, a: 8 });
  const reponse = faute('deuxPoints', 2, { de: 14, a: 14 });
  assert.equal(montrer(montree, lue(reponse, true)), reponse);
});

test('aMontrer: a mistake shown stays while another one, being written, may hide it', () => {
  const montree = faute('ouvert', 4, { ligneMoteur: 5 });
  // MicroPython stops above.
  assert.equal(montrer(montree, lue(faute('deuxPoints', 2), true)), montree);
  assert.equal(montrer(montree, lue(faute('deuxPoints', 2), true), PAUSE_LONGUE_MS).ligne, 2);
  // On the line of the mistake, without a sure cause.
  assert.equal(montrer(montree, lue(faute('autre', 4, { ligneMoteur: 5 }), true)), montree);
  // return outside a function is only looked for in a text without another mistake.
  const sens = faute('horsFonction', 2);
  assert.equal(montrer(sens, lue(faute('deuxPoints', 5), true)), sens);
  // The curly quotes are looked for first.
  const courbe = faute('guillemetCourbe', 6, { ligneMoteur: null });
  assert.equal(montrer(montree, lue(courbe, true)), montree);
  assert.equal(montrer(courbe, lue(faute('deuxPoints', 2), true)), null);
});

test('aMontrer: a mistake shown stays while its own line is written', () => {
  const montree = faute('deuxPoints', 3);
  for (const cause of ['guillemet', 'ouvert', 'autre'])
    assert.equal(montrer(montree, lue(faute(cause, 3, { ligneMoteur: 4 }), true)), montree);
  assert.equal(montrer(montree, lue(faute('ouvert', 3), true), PAUSE_LONGUE_MS).cause, 'ouvert');
});

test('aMontrer: a return outside a function says that the rest is right', () => {
  for (const cause of ['horsFonction', 'horsBoucle']) {
    const nouvelle = faute(cause, 2);
    assert.equal(montrer(faute('ouvert', 4), lue(nouvelle, true)), null);
    assert.equal(montrer(faute('deuxPoints', 2), lue(nouvelle, true)), null);
    // Between two of them, the first one found hides the other.
    const plusBas = faute('horsFonction', 4);
    assert.equal(montrer(plusBas, lue(nouvelle, true)), plusBas);
    assert.equal(montrer(faute('horsFonction', 1), lue(nouvelle, true)), null);
  }
});

test('aMontrer: a mistake shown goes when MicroPython is past it', () => {
  const montree = faute('ouvert', 2, { ligneMoteur: 3 });
  assert.equal(montrer(montree, lue(faute('deuxPoints', 5), true)), null);
  const suivante = faute('deuxPoints', 5);
  assert.equal(montrer(montree, lue(suivante)), suivante);
});

// ---- In the state of CodeMirror.

const etat = (doc, extensions = []) =>
  EditorState.create({ doc, extensions: [signaler, extensions] });
const poser = (s, f) => s.update({ effects: poserFaute.of(f) }).state;
const bulles = (s) => s.facet(showTooltip).filter(Boolean);
const texteDe = (s, lieu) => (lieu ? s.sliceDoc(lieu.de, lieu.a) : null);
const cause = (s) => texteDe(s, causeDe(s.doc, fauteMontree(s)));
const souligne = (s) => texteDe(s, ligneFautive(s.doc, fauteMontree(s)));

const DOC = "x = 1\nprint('a'\ny = 2\n";
const PARENTHESE = { cause: 'ouvert', detail: '(', de: 11, a: 12, ligne: 2, ligneMoteur: 3 };

test('the mistake follows the text', () => {
  let s = poser(etat(DOC), PARENTHESE);
  assert.equal(cause(s), '(');
  s = s.update({ changes: { from: 0, insert: '# a\n# b\n' } }).state;
  assert.equal(cause(s), '(');
  assert.deepEqual(fauteMontree(s), { ...PARENTHESE, de: 19, a: 20, ligne: 4, ligneMoteur: 5 });
  // What is typed on each side is not part of it.
  s = s.update({
    changes: [
      { from: 19, insert: 'a' },
      { from: 20, insert: 'b' },
    ],
  }).state;
  assert.equal(cause(s), '(');
});

test('the mistake goes with what is at fault', () => {
  const s = poser(etat(DOC), PARENTHESE);
  assert.equal(fauteMontree(s.update({ changes: { from: 11, to: 12 } }).state), null);
  const tout = { from: 0, to: DOC.length, insert: "print('b'" };
  assert.equal(fauteMontree(s.update({ changes: tout }).state), null);
});

test('the cause of a missing sign is the character before', () => {
  const doc = 'if x\n    pass';
  const f = { cause: 'deuxPoints', detail: null, de: 4, a: 4, ligne: 1, ligneMoteur: 1 };
  let s = poser(etat(doc), f);
  assert.equal(cause(s), 'x');
  s = s.update({ changes: { from: 4, insert: ':' } }).state;
  assert.equal(cause(s), 'x');
  // A character of two units.
  assert.equal(cause(poser(etat('# 😀'), { ...f, de: 4, a: 4 })), '😀');
  // Nothing before it on its line.
  assert.equal(cause(poser(etat('\n\n'), { ...f, de: 1, a: 1, ligne: 2 })), null);
});

test('the whole text of the line is underlined', () => {
  const lire = (doc, de, a, ligne) =>
    souligne(poser(etat(doc), { cause: 'x', detail: null, de, a, ligne, ligneMoteur: ligne }));
  assert.equal(lire(DOC, 11, 12, 2), "print('a'");
  // Neither the indentation nor the comment.
  assert.equal(lire('def f():\n    if x  # non\n', 17, 17, 2), 'if x');
  // A # in a string is not a comment, even without its quote.
  assert.equal(lire("print('a # b')", 5, 6, 1), "print('a # b')");
  assert.equal(lire("print('a # b  ", 6, 14, 1), "print('a # b  ");
  // The spaces at the start, when they are the cause.
  assert.equal(lire('x = 1\n    y = 2 # a', 6, 10, 2), '    y = 2');
  // A line with a comment only, and an empty one.
  assert.equal(lire('  # a', 2, 5, 1), '# a');
  assert.equal(lire('\n\n', 1, 1, 2), null);
});

test('the message comes and goes with the cursor, not the mistake', () => {
  let s = poser(etat(DOC), PARENTHESE);
  assert.equal(bulles(s).length, 0);
  s = s.update({ selection: { anchor: 8 } }).state;
  assert.equal(bulles(s).length, 1);
  s = s.update({ selection: { anchor: 0 } }).state;
  assert.equal(bulles(s).length, 0);
  assert.equal(cause(s), '(');
});

test('no message while the help on the code is open', () => {
  let ouverte = true;
  let s = etat(DOC, [bulleOuverte.of(() => ouverte)]);
  s = poser(s.update({ selection: { anchor: 8 } }).state, PARENTHESE);
  assert.equal(bulles(s).length, 0);
  assert.equal(cause(s), '(');
  ouverte = false;
  s = s.update({}).state;
  assert.equal(bulles(s).length, 1);
});

test('reprendre: the mistake goes to the state of the new text', () => {
  const ancien = poser(etat(DOC), PARENTHESE);
  const reprise = (texte) => {
    const s = reprendre(ancien, etat(texte));
    return s && { ...fauteMontree(s), cause: cause(s) };
  };
  const ici = { ...PARENTHESE, cause: '(' };
  assert.deepEqual(reprise(DOC), ici);
  assert.deepEqual(reprise(`${DOC}z = 3\n`), ici);
  // Above it, with Windows line endings or not.
  const plusBas = { ...ici, de: 15, a: 16, ligne: 3, ligneMoteur: 4 };
  assert.deepEqual(reprise(`# a\n${DOC}`), plusBas);
  assert.deepEqual(reprise(`# a\n${DOC}`.replaceAll('\n', '\r\n')), plusBas);
  // Its line has changed, or is gone.
  assert.equal(reprise("x = 1\nprint('a')\ny = 2\n"), null);
  assert.equal(reprise('x = 1\n'), null);
  assert.equal(reprise(''), null);
  // Without a mistake shown.
  assert.equal(reprendre(etat(DOC), etat(DOC)), null);
});

const nom = (detail, ligne, plus) =>
  faute('nomInconnu', ligne, { detail, ligneMoteur: null, aide: null, proposition: null, ...plus });

test('aMontrer: an unknown name waits while its line is written', () => {
  const n = nom('pritn', 2);
  assert.equal(montrer(null, lue(n)), n);
  assert.equal(montrer(null, lue(n, true), PAUSE_LONGUE_MS - 1), null);
  assert.equal(montrer(null, lue(n, true), PAUSE_LONGUE_MS), n);
  assert.equal(montrer(n, lue(n, true)), n);
  // Another name on the same line is another mistake.
  assert.equal(montrer(n, lue(nom('foo', 2), true)), null);
});

test('aMontrer: a name shown stays while a syntax error is being written', () => {
  const n = nom('pritn', 2);
  for (const ligne of [1, 2, 5]) {
    const f = faute('ouvert', ligne);
    assert.equal(montrer(n, lue(f, true)), n);
    assert.equal(montrer(n, lue(f, true), PAUSE_LONGUE_MS), f);
  }
  // The program is right for MicroPython: the syntax error is gone.
  assert.equal(montrer(faute('ouvert', 2), lue(n, true)), null);
});

test('nomsSurs: past those that the help is not sure of', () => {
  const noms = Array.from({ length: 60 }, (_, i) => ({ nom: `n${i}`, de: i, a: i + 1 }));
  const vus = [];
  const aider = ({ nom: n }) => (vus.push(n), n === 'n40' || n === 'n50' ? { aide: null } : null);
  assert.deepEqual(
    nomsSurs(noms, aider).map((n) => n.nom),
    ['n40', 'n50'],
  );
  assert.equal(nomsSurs(noms, () => ({ aide: null })).length, 20);
});

test('nomAMontrer: the first one, or the one shown while it is still unknown', () => {
  const noms = [
    { nom: 'pritn', de: 0, a: 5 },
    { nom: 'foo', de: 13, a: 16 },
    { nom: 'pritn', de: 17, a: 22 },
  ];
  const montrer = (detail, de) => nomAMontrer(noms, detail && nom(detail, 1, { de }));
  assert.equal(montrer(null), noms[0]);
  assert.equal(montrer('foo', 13), noms[1]);
  assert.equal(montrer('pritn', 17), noms[2]);
  assert.equal(montrer('pritn', 18), noms[0]);
  assert.equal(montrer('bar', 13), noms[0]);
  assert.equal(nomAMontrer(noms, faute('ouvert', 1, { de: 13 })), noms[0]);
  assert.equal(nomAMontrer([], nom('foo', 1)), null);
});
