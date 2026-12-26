import assert from 'node:assert/strict';
import test from 'node:test';
import { lirePanneau } from './controle.mjs';
import { estMontre, refusDe, textesMontres } from './panneau.mjs';

const panneau = (...description) => lirePanneau(description);

test('a control is shown with all that holds it: a group unfolded, a field with a button', () => {
  const ligne = (id) => ({ type: 'ligne', id, texte: id });
  const avec = (champs) =>
    panneau(
      { type: 'groupe', id: 'g', nom: 'G', contenu: [ligne('dans')], ...champs },
      { type: 'champ', id: 'envoi', nom: 'E', bouton: 'Envoyer', options: [ligne('option')] },
      { type: 'champ', id: 'seul', nom: 'S', options: [ligne('jamais')] },
      { ...ligne('non'), visible: false },
    );
  const replie = avec({});
  assert.ok(estMontre(replie, 'g'));
  assert.ok(!estMontre(replie, 'dans'), 'folded');
  assert.ok(estMontre(avec({ ouvert: true }), 'dans'));
  assert.ok(!estMontre(avec({ ouvert: true, visible: false }), 'dans'));
  assert.ok(estMontre(replie, 'option'));
  assert.ok(!estMontre(replie, 'jamais'), 'drawn with a button only');
  assert.ok(!estMontre(replie, 'non'));
  assert.ok(!estMontre(replie, 'autre'));
});

test('the texts shown are those of the page', () => {
  const liste = [
    { valeur: 'a', nom: 'Un' },
    { valeur: 'b', nom: 'Deux' },
  ];
  const c = panneau(
    { ...{ type: 'curseur', id: 't', nom: 'T', min: -10, max: 40, pas: 0.1 }, valeur: -5.5 },
    { ...{ type: 'curseur', id: 'zero', nom: 'Z', min: 0, max: 9, unite: '%' } },
    { type: 'valeur', id: 'v', nom: 'V', valeur: '21,5', unite: '°C' },
    { type: 'valeur', id: 'rien', nom: 'R' },
    { type: 'choix', id: 'c', nom: 'C', liste, valeur: 'b' },
    { type: 'journal', id: 'j', nom: 'J', vide: 'Aucun' },
    { type: 'ligne', id: 'l', texte: 'Prêt' },
    { type: 'ligne', id: 'non', texte: 'Non', visible: false },
  );
  const attendus = {
    ...{ t: ['−5,5'], zero: ['0 %'], v: ['21,5 °C'], rien: [''], c: ['Deux'] },
    ...{ j: ['Aucun'], l: ['Prêt'], non: [] },
  };
  for (const [id, textes] of Object.entries(attendus)) {
    assert.deepEqual(textesMontres(c, id), textes, id);
  }
  assert.deepEqual(textesMontres(c, 'j', [{ texte: 'un' }, { texte: 'deux' }]), ['un', 'deux']);
});

test('a dial writes its value as its range asks for, a degree beside its number', () => {
  const ecrit = (min, max, valeur, unite) => {
    const c = panneau({ type: 'cadran', id: 'a', nom: 'A', min, max, valeur, unite });
    assert.equal(refusDe(c, 'a', valeur), 'valeur', 'it only shows');
    return textesMontres(c, 'a')[0];
  };
  assert.equal(ecrit(0, 180, 90, '°'), '90°');
  assert.equal(ecrit(0, 180, 45.5, '°'), '45,5°');
  assert.equal(ecrit(-90, 90, -33.33328, '°'), '−33,3°');
  assert.equal(ecrit(-90, 90, -0.001, '°'), '0°');
  assert.equal(ecrit(0, 1, 0.256, 'tour'), '0,256 tour');
  assert.equal(ecrit(0, 5000, 1234.5), '1235');
  assert.equal(ecrit(0, 1e-200, 0), '0');
});

test('what the pupil cannot do is refused, and why', () => {
  const c = panneau(
    { type: 'curseur', id: 't', nom: 'T', min: -10, max: 40, pas: 0.1 },
    { type: 'curseur', id: 'demi', nom: 'D', min: 0, max: 10, pas: 0.5 },
    { type: 'nombre', id: 'n', nom: 'N', min: 0, max: 255 },
    { type: 'nombre', id: 'x', nom: 'X', min: 0, max: 1, pas: 0.1 },
    { type: 'champ', id: 'm', nom: 'M' },
    { type: 'bouton', id: 'b', nom: 'B' },
    { type: 'choix', id: 'c', nom: 'C', liste: [{ valeur: 'a', nom: 'Un' }] },
    { type: 'groupe', id: 'g', nom: 'G', contenu: [{ type: 'bouton', id: 'dans', nom: 'D' }] },
    { type: 'ligne', id: 'l', texte: 'Prêt' },
  );
  const cas = [
    ...[-10, 40, 0.3, 21.1, -5.5].map((v) => ['t', v, null]),
    ...[
      ['t', 41, 'bornes'],
      ['t', NaN, 'bornes'],
      ['t', '20', 'valeur'],
      ['demi', 2.5, null],
      ['demi', 2.4, 'pas'],
      ['n', 4, null],
      ['n', 4.5, 'entier'],
      ['n', 256, 'entier'],
      ['n', NaN, 'entier'],
      ['x', 0.25, null],
      ['x', 2, 'bornes'],
      ['m', '', null],
      ['m', 5, 'valeur'],
      ['b', null, null],
      ['b', 1, 'valeur'],
      ['c', 'a', null],
      ['c', 'z', 'liste'],
      ['g', true, null],
      ['g', null, 'valeur'],
      ['dans', null, 'cache'],
      ['l', null, 'valeur'],
      ['z', null, 'inconnu'],
    ],
  ];
  for (const [id, valeur, refus] of cas)
    assert.equal(refusDe(c, id, valeur), refus, `${id} ${valeur}`);
});

test('a held button: true or false, and always released', () => {
  const touche = { type: 'touche', id: 't', nom: 'T' };
  const montree = panneau(touche);
  assert.equal(refusDe(montree, 't', true), null);
  assert.equal(refusDe(montree, 't', false), null);
  assert.equal(refusDe(montree, 't', null), 'valeur');
  assert.equal(refusDe(montree, 't', 1), 'valeur');
  const repliee = { type: 'groupe', id: 'g', nom: 'G', contenu: [touche] };
  for (const cachee of [panneau({ ...touche, visible: false }), panneau(repliee)]) {
    assert.equal(refusDe(cachee, 't', true), 'cache');
    assert.equal(refusDe(cachee, 't', false), null);
  }
});

test('leds: their sentence, and they only show', () => {
  const c = panneau({ type: 'leds', id: 'a', nom: 'Anneau', forme: 'anneau', nombre: 8 });
  assert.deepEqual(textesMontres(c, 'a'), ['Anneau : 8 LED, luminosité 100 %']);
  assert.equal(refusDe(c, 'a', new Uint8Array(24)), 'valeur');
});
