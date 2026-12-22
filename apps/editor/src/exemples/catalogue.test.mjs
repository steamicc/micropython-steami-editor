import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TEXTES } from '../textes/fr.mjs';
import {
  chercher,
  creerChargeur,
  ErreurExemple,
  exempleAOuvrir,
  exempleDeLAdresse,
  FORMAT_INDEX,
  ID_EXEMPLE,
  indexValide,
  retirerExemple,
  enRecherche,
  SANS_FILTRE,
  versions,
} from './catalogue.mjs';

const ex = (id, groupe, titre, description = '', materiel = '') => ({
  id,
  groupe,
  titre,
  description,
  materiel,
  composants: [],
  fichiers: ['main.py'],
  lien: { url: 'https://wiki.steami.cc/x', page: 'P', site: 'wiki STeaMi' },
});

const index = {
  format: FORMAT_INDEX,
  version: 'v1',
  entrees: [
    { cle: 'apprendre', nom: 'Apprendre' },
    { cle: 'explorer', nom: 'Explorer la carte' },
    { cle: 'projet', nom: 'Réaliser un projet' },
  ],
  groupes: [
    { cle: 'ecran', nom: 'Écran', entree: 'explorer', niveau: 'debutant' },
    { cle: 'premiers', nom: 'Premiers programmes', entree: 'apprendre', niveau: 'debutant' },
    { cle: 'capteurs', nom: 'Capteurs', entree: 'explorer', niveau: 'debutant' },
    { cle: 'vide', nom: 'Vide', entree: 'projet', niveau: 'debutant' },
  ],
  composants: [
    { cle: 'ecran', nom: 'Écran' },
    { cle: 'distance', nom: 'Distance' },
  ],
  exemples: [
    {
      ...ex('capteurs/meteo', 'capteurs', 'Station météo', 'Lit la Température.', 'BME280'),
      composants: ['ecran'],
      aAjouter: 'une batterie',
    },
    {
      ...ex('capteurs/distance', 'capteurs', 'Mesure', 'Affiche la distance sur l’écran.'),
      composants: ['ecran', 'distance'],
    },
    ex('ecran/montre', 'ecran', 'Montre'),
    ex('io/led', 'premiers', 'Clignoter'),
    { ...ex('io/led-bleue', 'premiers', 'La LED bleue'), varianteDe: 'io/led' },
    { ...ex('io/led-verte', 'premiers', 'La LED verte'), varianteDe: 'io/led' },
  ],
};

// [[entry, [[group, [ids]]]]]
const forme = (resultat) =>
  resultat.map((e) => [e.cle, e.groupes.map((g) => [g.cle, g.exemples.map((x) => x.id)])]);

test('an empty search gives the entries, their groups and their examples, without the variants', () => {
  const r = chercher(index, '  ');
  assert.deepEqual(forme(r), [
    ['apprendre', [['premiers', ['io/led']]]],
    [
      'explorer',
      [
        ['ecran', ['ecran/montre']],
        ['capteurs', ['capteurs/meteo', 'capteurs/distance']],
      ],
    ],
  ]);
  assert.equal(r[1].nom, 'Explorer la carte');
  assert.equal(r[1].groupes[0].nom, 'Écran');
});

test('a search ignores accents and case and looks in every field', () => {
  const ids = (texte) => forme(chercher(index, texte)).flatMap(([, g]) => g.flatMap(([, l]) => l));
  assert.deepEqual(ids('TEMPERATURE'), ['capteurs/meteo']);
  assert.deepEqual(ids('bme280'), ['capteurs/meteo']);
  assert.deepEqual(ids('capteurs/dist'), ['capteurs/distance']);
  // The name of a group, not that of an entry.
  assert.deepEqual(ids('ecran'), ['ecran/montre', 'capteurs/distance']);
  assert.deepEqual(ids('explorer'), []);
});

test('every word must match', () => {
  assert.deepEqual(forme(chercher(index, 'distance ecran')), [
    ['explorer', [['capteurs', ['capteurs/distance']]]],
  ]);
  assert.deepEqual(chercher(index, 'distance volcan'), []);
  assert.deepEqual(chercher(index, 'zzz'), []);
});

test('a search finds a variant, under its own title', () => {
  const [{ groupes }] = chercher(index, 'led bleue');
  assert.deepEqual(
    groupes[0].exemples.map((e) => e.titre),
    ['La LED bleue'],
  );
});

test('the filters keep a component, what needs only the board, and join the search', () => {
  const avec = (texte, filtres) => forme(chercher(index, texte, { ...SANS_FILTRE, ...filtres }));
  assert.deepEqual(avec('', { composant: 'distance' }), [
    ['explorer', [['capteurs', ['capteurs/distance']]]],
  ]);
  assert.deepEqual(avec('', { composant: 'ecran', sansAjout: true }), [
    ['explorer', [['capteurs', ['capteurs/distance']]]],
  ]);
  // Still no variant: nothing was asked for by name.
  assert.deepEqual(avec('', { sansAjout: true })[0], ['apprendre', [['premiers', ['io/led']]]]);
  assert.deepEqual(avec('station', { sansAjout: true }), []);
});

test('something is searched for: words, a component or the box', () => {
  assert.equal(enRecherche('  '), false);
  assert.equal(enRecherche('  ', SANS_FILTRE), false);
  assert.equal(enRecherche('led', SANS_FILTRE), true);
  assert.equal(enRecherche('', { composant: 'ecran', sansAjout: false }), true);
  assert.equal(enRecherche('', { composant: null, sansAjout: true }), true);
});

test('the versions of an example, from the one of the lists and from a variant', () => {
  const de = (id) => {
    const v = versions(
      index,
      index.exemples.find((e) => e.id === id),
    );
    return [v.principal?.id ?? null, v.variantes.map((e) => e.id)];
  };
  assert.deepEqual(de('io/led'), [null, ['io/led-bleue', 'io/led-verte']]);
  assert.deepEqual(de('io/led-bleue'), ['io/led', ['io/led-verte']]);
  assert.deepEqual(de('ecran/montre'), [null, []]);
});

const reponse = (corps, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => {
    if (corps instanceof Error) throw corps;
    return corps;
  },
});
const BASE = '/exemples/';
const exemple = { id: 'ecran/montre', fichiers: [{ nom: 'main.py', contenu: 'x' }] };

test('the loader reads the index and an example at their addresses and remembers them', async () => {
  const urls = [];
  const c = creerChargeur({
    base: BASE,
    recuperer: async (url) => {
      urls.push(url);
      return reponse(url.endsWith('index.json') ? index : exemple);
    },
  });
  assert.equal(await c.index(), index);
  assert.equal(await c.index(), index);
  assert.deepEqual(await c.exemple('ecran/montre'), exemple);
  await c.exemple('ecran/montre');
  assert.deepEqual(urls, ['/exemples/index.json', '/exemples/ecran/montre.json']);
});

test('two simultaneous calls share one request', async () => {
  let n = 0;
  const c = creerChargeur({
    base: BASE,
    recuperer: async (url) => {
      n++;
      return reponse(url.endsWith('index.json') ? index : exemple);
    },
  });
  await Promise.all([c.index(), c.index(), c.exemple('ecran/montre'), c.exemple('ecran/montre')]);
  assert.equal(n, 2);
});

const type = (t) => (e) => e instanceof ErreurExemple && e.type === t;

test('404 is change; network failure, 500 and a body that is not JSON are reseau', async () => {
  const essai = (recuperer) => creerChargeur({ base: BASE, recuperer }).exemple('ecran/montre');
  await assert.rejects(
    essai(async () => reponse({}, 404)),
    type('change'),
  );
  await assert.rejects(
    essai(async () => reponse({}, 500)),
    type('reseau'),
  );
  await assert.rejects(
    essai(async () => {
      throw new TypeError('offline');
    }),
    type('reseau'),
  );
  await assert.rejects(
    essai(async () => reponse(new SyntaxError('<html>'))),
    type('reseau'),
  );
  await assert.rejects(
    creerChargeur({ base: BASE, recuperer: async () => reponse('<html>') }).index(),
    type('reseau'),
  );
});

const lireIndex = (corps) =>
  creerChargeur({ base: BASE, recuperer: async () => reponse(corps) }).index();

test('an index of another format asks to reload the page', async () => {
  for (const format of [undefined, null, 0, FORMAT_INDEX + 1, String(FORMAT_INDEX)]) {
    await assert.rejects(lireIndex({ ...index, format }), (e) => {
      assert.equal(e.type, 'format');
      assert.equal(e.message, TEXTES.exemplesMisAJour);
      return e.recharger === true;
    });
  }
  await assert.rejects(lireIndex(null), (e) => e.type === 'reseau' && !e.recharger);
});

test('a page that does not know the entries refuses this index, and the other way round', () => {
  assert.equal(FORMAT_INDEX, 3);
  assert.equal(indexValide({ ...index, format: 2 }), false);
});

test('one malformed entry refuses the index, with the same message', async () => {
  const bonne = index.exemples[0];
  const mauvaises = [
    null,
    'ecran/montre',
    { ...bonne, id: '../montre' },
    { ...bonne, groupe: 'inconnu' },
    { ...bonne, titre: undefined },
    { ...bonne, titre: '' },
    { ...bonne, description: { fr: 'x' } },
    { ...bonne, materiel: null },
    { ...bonne, fichiers: undefined },
    { ...bonne, fichiers: [] },
    { ...bonne, fichiers: [{ nom: 'main.py' }] },
    { ...bonne, lien: undefined },
    { ...bonne, lien: { ...bonne.lien, page: undefined } },
    { ...bonne, lien: { ...bonne.lien, url: 'javascript:alert(1)' } },
    { ...bonne, revisions: 'V1a' },
    { ...bonne, revisions: [] },
    { ...bonne, confirmation: {} },
    { ...bonne, essai: { taille: 1 } },
    { ...bonne, composants: undefined },
    { ...bonne, aAjouter: '' },
    { ...bonne, varianteDe: 'io/inconnu' },
    // A variant of a variant.
    { ...bonne, varianteDe: 'io/led-bleue' },
  ];
  for (const mauvaise of mauvaises) {
    const recu = { ...index, exemples: [...index.exemples, mauvaise] };
    await assert.rejects(lireIndex(recu), type('format'), JSON.stringify(mauvaise));
  }
  for (const champs of [
    { exemples: {} },
    { groupes: undefined },
    { groupes: [...index.groupes, null] },
    { groupes: [...index.groupes, { cle: 'a"b', nom: 'A' }] },
    { groupes: [...index.groupes, { cle: 'a' }] },
    { groupes: [...index.groupes, { cle: 'a', nom: 'A', entree: 'inconnue' }] },
    { entrees: undefined },
    { composants: [{ cle: 'ecran' }] },
  ]) {
    await assert.rejects(
      lireIndex({ ...index, ...champs }),
      type('format'),
      JSON.stringify(champs),
    );
  }
});

test('what a later release may add is accepted: an unknown reason, a field, a group', () => {
  const entree = {
    ...index.exemples[0],
    revisions: ['V1a'],
    confirmation: 'Efface tout',
    essai: 'nouveau',
    niveau: 2,
  };
  const groupes = [...index.groupes, { cle: 'nouveau', nom: 'Nouveau', entree: 'projet' }];
  assert.equal(indexValide({ ...index, groupes, exemples: [entree] }), true);
});

test('an example missing or of another shape has changed: reload the page', async () => {
  const lire = (corps, status) =>
    creerChargeur({ base: BASE, recuperer: async () => reponse(corps, status) }).exemple(
      'ecran/montre',
    );
  const { id, fichiers } = exemple;
  for (const [corps, status] of [
    [{}, 404],
    [null],
    [{ id }],
    [{ id: 'io/led', fichiers }],
    [{ id, fichiers: [] }],
    [{ id, fichiers: [null] }],
    [{ id, fichiers: [{ nom: 'main.py', contenu: 1 }] }],
    [{ id, fichiers: [{ nom: 'aide.py', contenu: 'x' }] }],
  ]) {
    await assert.rejects(
      lire(corps, status),
      (e) => e.type === 'change' && e.message === TEXTES.exemplesChanges && e.recharger === true,
      JSON.stringify(corps),
    );
  }
});

test('the cache of the browser is asked to check: a reload gets the new files', async () => {
  const options = [];
  const c = creerChargeur({
    base: BASE,
    recuperer: async (url, o) => {
      options.push(o);
      return reponse(url.endsWith('index.json') ? index : exemple);
    },
  });
  await c.index();
  await c.exemple('ecran/montre');
  assert.deepEqual(options, [{ cache: 'no-cache' }, { cache: 'no-cache' }]);
});

test('a failure is not remembered: the next call asks again', async () => {
  let n = 0;
  const c = creerChargeur({
    base: BASE,
    recuperer: async () => {
      n++;
      return n === 1 ? reponse({}, 500) : reponse(exemple);
    },
  });
  await assert.rejects(c.exemple('ecran/montre'), type('reseau'));
  assert.deepEqual(await c.exemple('ecran/montre'), exemple);
  assert.equal(n, 2);
});

test('an invalid identifier is introuvable without any request', async () => {
  const c = creerChargeur({
    base: BASE,
    recuperer: async () => assert.fail('no request expected'),
  });
  for (const id of ['../x', 'a/../b', 'ecran', 'Ecran/Montre', 'a/b/c', '', 'a/b?x', undefined]) {
    await assert.rejects(c.exemple(id), type('introuvable'));
  }
  assert.match('ecran/montre', ID_EXEMPLE);
});

const adresse = (search, hash = '') => ({ pathname: '/', search, hash });

test('exempleDeLAdresse reads the raw value, whether encoded or not', () => {
  assert.equal(exempleDeLAdresse(adresse('?exemple=ecran%2Fmontre')), 'ecran/montre');
  assert.equal(exempleDeLAdresse(adresse('?exemple=ecran/montre')), 'ecran/montre');
  assert.equal(exempleDeLAdresse(adresse('?a=1&exemple=io%2Fled&exemple=autre')), 'io/led');
  assert.equal(exempleDeLAdresse(adresse('?exemple=')), '');
  assert.equal(exempleDeLAdresse(adresse('?exemples=x')), null);
  assert.equal(exempleDeLAdresse(adresse('')), null);
  assert.equal(exempleDeLAdresse(undefined), null);
});

test('retirerExemple removes every exemple parameter and keeps the rest and the fragment', () => {
  const appels = [];
  const history = { state: { s: 1 }, replaceState: (...a) => appels.push(a) };
  retirerExemple(adresse('?a=1&exemple=io%2Fled&b=2&exemple=x', '#projet=Zz'), history);
  assert.deepEqual(appels, [[{ s: 1 }, '', '/?a=1&b=2#projet=Zz']]);
  appels.length = 0;
  retirerExemple(adresse('?exemple=io/led'), history);
  assert.deepEqual(appels, [[{ s: 1 }, '', '/']]);
  appels.length = 0;
  retirerExemple(adresse('?a=1', '#x'), history);
  retirerExemple(adresse(''), history);
  assert.equal(appels.length, 0);
});

test('exempleAOuvrir: an id, one that cannot exist, or nothing; a share link comes first', () => {
  assert.deepEqual(exempleAOuvrir(adresse('?exemple=ecran%2Fmontre')), { id: 'ecran/montre' });
  assert.deepEqual(exempleAOuvrir(adresse('?exemple=ecran/montre', '#preparer')), {
    id: 'ecran/montre',
  });
  for (const valeur of ['', 'montre', '../x', 'ecran/../x', 'Ecran/Montre', '%E9']) {
    assert.deepEqual(exempleAOuvrir(adresse(`?exemple=${valeur}`)), { introuvable: true }, valeur);
  }
  assert.equal(exempleAOuvrir(adresse('?exemple=ecran/montre', '#projet=Zz')), null);
  assert.equal(exempleAOuvrir(adresse('?exemple=ecran/montre', '#p=abcdefghijklmnopqrstuv')), null);
  assert.equal(exempleAOuvrir(adresse('?a=1')), null);
});
