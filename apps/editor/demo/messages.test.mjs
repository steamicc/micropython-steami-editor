import assert from 'node:assert/strict';
import test from 'node:test';
import { dansLeWiki, direEchec, direEtat, direPrete, lireMessage } from './messages.mjs';

const PAGE = { parent: {}, location: { origin: 'https://wiki.steami.cc' } };
const LECTURE = {
  ...{ capteurs: ['temperature'], radio: false, jacdac: false },
  ...{ modulesJacdac: [], fichierUsb: false, son: false },
};
const PROGRAMME = {
  ...{ type: 'steami-demo:programme', contrat: 1, id: 'inovmicro/i11-thermometre' },
  fichiers: [{ nom: 'main.py', contenu: 'print(1)\n' }],
  ...{ lecture: LECTURE, consigne: 'Faire glisser Température.', theme: 'sombre', clavier: true },
};
const recu = (data, reste = {}) =>
  lireMessage({ data, origin: PAGE.location.origin, source: PAGE.parent, ...reste }, PAGE);

test('a program of the wiki', () => {
  const { type, contrat, ...reste } = PROGRAMME;
  assert.equal(contrat, 1);
  assert.deepEqual(recu(PROGRAMME), { type: type.replace('steami-demo:', ''), ...reste });
});

test('a theme', () => {
  assert.deepEqual(recu({ type: 'steami-demo:theme', theme: 'sombre' }), {
    ...{ type: 'theme', theme: 'sombre' },
  });
  // Another word is that of the light one.
  assert.equal(recu({ type: 'steami-demo:theme', theme: 'dark' }).theme, 'clair');
  assert.equal(recu({ ...PROGRAMME, theme: undefined }).theme, 'clair');
});

test('nothing from another site, another window, or another tool', () => {
  assert.equal(recu(PROGRAMME, { origin: 'https://exemple.org' }), null);
  assert.equal(recu(PROGRAMME, { source: {} }), null);
  assert.equal(recu(PROGRAMME, { source: null }), null);
  for (const data of [undefined, null, 'texte', 3, {}, { type: 'autre' }, { type: 7 }])
    assert.equal(recu(data), null, JSON.stringify(data));
});

test('a program that this page does not understand is told, not run', () => {
  const REFUS = { type: 'refus' };
  for (const change of [
    ...[{ contrat: 2 }, { contrat: undefined }, { fichiers: [] }, { fichiers: null }],
    ...[{ fichiers: [{ nom: 'main.py' }] }, { lecture: null }, { lecture: {} }],
    ...[{ lecture: { ...LECTURE, modulesJacdac: undefined } }, { consigne: 3 }],
  ])
    assert.deepEqual(recu({ ...PROGRAMME, ...change }), REFUS, JSON.stringify(change));
});

test('what the page says', () => {
  assert.deepEqual(direPrete('ok'), {
    ...{ type: 'steami-demo:prete', contrat: 1, isolation: 'ok' },
  });
  assert.deepEqual(direEtat('marche'), { type: 'steami-demo:etat', etat: 'marche' });
  assert.deepEqual(direEchec('isolation'), { type: 'steami-demo:echec', code: 'isolation' });
});

test('whether the wiki is around the page', () => {
  const location = { origin: 'https://wiki.steami.cc' };
  const seule = { location };
  seule.parent = seule;
  assert.equal(dansLeWiki(seule), false);
  assert.equal(dansLeWiki({ location, parent: { location } }), true);
  assert.equal(dansLeWiki({ location, parent: { location: { origin: 'https://a.fr' } } }), false);
  const ailleurs = {
    get location() {
      throw new DOMException('cross-origin', 'SecurityError');
    },
  };
  assert.equal(dansLeWiki({ location, parent: ailleurs }), false);
});
