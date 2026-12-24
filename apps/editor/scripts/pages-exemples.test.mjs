import assert from 'node:assert/strict';
import test from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { avecBibliotheques, pagesExemples, rubriques, verifierPages } from './pages-exemples.mjs';

const W = 'https://wiki.steami.cc/docs/software/micropython';
const L = 'https://wiki.labaixbidouille.com/ressources/inovmicro-exao';
const SAMPLE = '.external/micropython-steami-sample/examples';

const page = (chemin, titre, corps) => ({
  chemin: `docs/software/micropython/${chemin}`,
  texte: `---\ntitle: ${titre}\n---\n\n${corps}\n`,
});
const bloc = (id, meta = '') =>
  `\`\`\`python file=${SAMPLE}/${id}/main.py${meta}\nprint(1)\n\`\`\``;

// The home page is always there, as in the real wiki.
const BASE = [page('index.md', 'MicroPython', '# MicroPython')];

const resoudre = (ids, wiki, lab = [], declarent = new Set()) =>
  pagesExemples({ ids, wiki: [...BASE, ...wiki], lab, declarent });

test('a block under a heading with an explicit anchor', () => {
  const r = resoudre(
    ['capteurs/a'],
    [
      page(
        'capteurs/a.md',
        'Capteur A',
        `# Capteur A\n\n## Mesurer {#mesure}\n\n${bloc('capteurs/a')}`,
      ),
    ],
  );
  assert.deepEqual(r['capteurs/a'], {
    url: `${W}/capteurs/a#mesure`,
    page: 'Mesurer',
    site: 'wiki STeaMi',
  });
});

test('a block under "Le programme" is named after its page', () => {
  const r = resoudre(
    ['capteurs/a'],
    [page('capteurs/a.md', 'Capteur A', `## Le programme\n\n${bloc('capteurs/a')}`)],
  );
  assert.deepEqual(r['capteurs/a'], {
    url: `${W}/capteurs/a#le-programme`,
    page: 'Capteur A',
    site: 'wiki STeaMi',
  });
});

test('an accented heading without anchor gets the GitHub slug, repeated ones -1, -2', () => {
  const r = resoudre(
    ['capteurs/a', 'capteurs/b'],
    [
      page(
        'capteurs/a.md',
        'Capteur A',
        `## Écouter le son\n\ntexte\n\n## Écouter le son\n\n${bloc('capteurs/a')}\n\n## Écouter le son\n\n${bloc('capteurs/b')}`,
      ),
    ],
  );
  assert.equal(r['capteurs/a'].url, `${W}/capteurs/a#écouter-le-son-1`);
  assert.equal(r['capteurs/b'].url, `${W}/capteurs/a#écouter-le-son-2`);
});

test('a heading inside a code fence is not a heading', () => {
  const r = resoudre(
    ['capteurs/a'],
    [
      page(
        'capteurs/a.md',
        'Capteur A',
        `## Vrai titre\n\n\`\`\`bash\n# commentaire\n\`\`\`\n\n${bloc('capteurs/a')}`,
      ),
    ],
  );
  assert.equal(r['capteurs/a'].url, `${W}/capteurs/a#vrai-titre`);
});

test('an example shown in several places: the page of its group comes first, then the code', () => {
  const wiki = [
    page('a-premier.md', 'Premier', `## Ici {#ici}\n\n<LienSample id="activites/x" />`),
    page('b-code.md', 'Code', `## Code {#code}\n\n${bloc('activites/x')}`),
    page('projets/jeux/x.md', 'Jeu X', `# Jeu X\n\n<LienSample id="activites/x" />`),
  ];
  const url = (rubriqueDe) =>
    pagesExemples({ ids: ['activites/x'], wiki: [...BASE, ...wiki], lab: [], rubriqueDe })[
      'activites/x'
    ].url;
  assert.equal(url(new Map([['activites/x', 'projets/jeux']])), `${W}/projets/jeux/x`);
  assert.equal(url(undefined), `${W}/b-code#code`);
  assert.equal(url(new Map([['activites/x', 'projets/jeu']])), `${W}/b-code#code`);
});

test('confirm="…" on any block of the example is kept', () => {
  const r = resoudre(
    ['stockage/z'],
    [
      page(
        'stockage/z.md',
        'Z',
        `## Un {#un}\n\n${bloc('stockage/z')}\n\n## Deux {#deux}\n\n${bloc('stockage/z', ' confirm="Efface tout"')}`,
      ),
    ],
  );
  assert.equal(r['stockage/z'].confirmation, 'Efface tout');
  assert.equal(r['stockage/z'].essai, undefined);
});

test('norun leaves no reason for an example that declares its libraries', () => {
  const wiki = [
    page(
      'communication/j.md',
      'Jacdac',
      `## B {#b}\n\n${bloc('communication/jacdac-bouton', ' norun')}\n\n${bloc('activites/demo', ' norun')}`,
    ),
  ];
  const ids = ['communication/jacdac-bouton', 'activites/demo'];
  const r = resoudre(ids, wiki, [], new Set(['communication/jacdac-bouton']));
  assert.equal('essai' in r['communication/jacdac-bouton'], false);
  assert.equal(r['activites/demo'].essai, 'taille');
  // The name of an example says nothing.
  assert.equal(resoudre(ids, wiki)['communication/jacdac-bouton'].essai, 'taille');
});

test('the examples of the archive that declare libraries', () => {
  const paquet = (nom) =>
    `{"deps":[["github:steamicc/micropython-steami-lib/lib/${nom}","latest"]]}`;
  const archive = (fichiers) =>
    zipSync(Object.fromEntries(Object.entries(fichiers).map(([n, t]) => [n, strToU8(t)])));
  const octets = archive({
    'examples/io/a/main.py': 'x',
    'examples/io/b/main.py': 'x',
    'examples/io/b/package.json': paquet('jacdac'),
    'interfaces.json': '{}',
  });
  assert.deepEqual(avecBibliotheques(octets), new Set(['io/b']));
  assert.throws(
    () => avecBibliotheques(archive({ 'examples/io/b/package.json': paquet('autre') })),
    /io\/b: unknown dependency/,
  );
  assert.throws(
    () => avecBibliotheques(archive({ 'examples/io/package.json': paquet('jacdac') })),
    /unexpected path/,
  );
});

test('norun counts only when no block of the example allows the run', () => {
  const r = resoudre(
    ['activites/demo'],
    [
      page(
        'activites/d.md',
        'D',
        `## A {#a}\n\n${bloc('activites/demo', ' norun')}\n\n## B {#b}\n\n${bloc('activites/demo')}`,
      ),
    ],
  );
  assert.equal(r['activites/demo'].essai, undefined);
});

test('a code name as heading gives the title of the page', () => {
  const r = resoudre(
    ['activites/color-lamp', 'activites/b'],
    [
      page(
        'activites/c.md',
        'Lampe de couleur',
        `## color_lamp {#color-lamp}\n\n${bloc('activites/color-lamp')}\n\n## digitalCompass\n\n${bloc('activites/b')}`,
      ),
    ],
  );
  assert.equal(r['activites/color-lamp'].page, 'Lampe de couleur');
  assert.equal(r['activites/color-lamp'].url, `${W}/activites/c#color-lamp`);
  assert.equal(r['activites/b'].page, 'Lampe de couleur');
});

test('index.md gives the address of its folder', () => {
  const r = resoudre(
    ['ecran/montre'],
    [page('ecran/index.md', 'Écran', `## Montre {#montre}\n\n<LienSample id="ecran/montre" />`)],
  );
  assert.equal(r['ecran/montre'].url, `${W}/ecran#montre`);
});

test('an example of the Wiki@LAB', () => {
  const r = resoudre(
    ['inovmicro/musique', 'kit-cyber/c1'],
    [],
    [
      {
        chemin: 'site/docs/inovmicro-exao/i07-musique.md',
        texte: `---\ntitle: Composer une mélodie\n---\n\n## Code\n\n${bloc('inovmicro/musique')}`,
      },
      {
        chemin: 'site/docs/inovmicro-exao/c01-carte.md',
        texte: `---\ntitle: Carte\n---\n\n${bloc('kit-cyber/c1')}`,
      },
    ],
  );
  assert.deepEqual(r['inovmicro/musique'], {
    url: `${L}/i07-musique`,
    page: 'Composer une mélodie',
    site: 'Wiki@LAB',
  });
  assert.equal(r['kit-cyber/c1'].url, `${L}/c01-carte`);
});

test('the Wiki@LAB pages c01 and c02 come last', () => {
  const lab = [
    ['c01-a.md', 'C01'],
    ['i01-b.md', 'I01'],
  ].map(([f, t]) => ({
    chemin: `site/docs/inovmicro-exao/${f}`,
    texte: `---\ntitle: ${t}\n---\n\n${bloc('inovmicro/x')}`,
  }));
  assert.equal(resoudre(['inovmicro/x'], [], lab)['inovmicro/x'].url, `${L}/i01-b`);
});

test('the wiki STeaMi wins over the Wiki@LAB', () => {
  const r = resoudre(
    ['inovmicro/x'],
    [page('io/led-lab.md', 'LED lab', `## Essai {#essai}\n\n<LienSample id="inovmicro/x" />`)],
    [
      {
        chemin: 'site/docs/inovmicro-exao/i01-b.md',
        texte: `---\ntitle: I01\n---\n\n${bloc('inovmicro/x')}`,
      },
    ],
  );
  assert.equal(r['inovmicro/x'].site, 'wiki STeaMi');
});

test('an example nothing shows: twin of its page of blocks, then its group, then the home page', () => {
  const blocs = (chemin, id) => ({
    chemin: `docs/software/blocs/${chemin}`,
    texte: `<Blocs sample="${id}" alt="…" />`,
  });
  const ids = ['distance/mesure', 'distance/seule', 'nouveau/essai'];
  const r = pagesExemples({
    ids,
    wiki: [
      ...BASE,
      page('explorer/distance/index.md', 'Distance', '# Distance'),
      page('explorer/distance/mesurer.md', 'Mesurer', '# Mesurer'),
      blocs('avance.md', 'distance/mesure'),
      blocs('explorer/distance/mesurer.md', 'distance/mesure'),
      blocs('explorer/distance/seule.md', 'distance/seule'),
    ],
    lab: [],
    rubriqueDe: new Map(ids.slice(0, 2).map((id) => [id, 'explorer/distance'])),
  });
  assert.equal(r['distance/mesure'].url, `${W}/explorer/distance/mesurer`);
  assert.equal(r['distance/seule'].url, `${W}/explorer/distance`);
  assert.deepEqual(r['nouveau/essai'], { url: W, page: 'MicroPython', site: 'wiki STeaMi' });
});

test('the pages for the classroom, outside the languages, are found under their group', () => {
  const classe = (chemin, titre, corps) => ({
    chemin: `docs/software/pour-la-classe/${chemin}`,
    texte: `---\ntitle: ${titre}\n---\n\n${corps}\n`,
  });
  const ids = ['exao/pendule', 'exao/seul'];
  const r = pagesExemples({
    ids,
    wiki: [
      ...BASE,
      page('explorer/mouvement.md', 'Mouvement', `## Le programme\n\n${bloc(ids[0])}`),
      classe('exao/index.md', 'ExAO', '# ExAO'),
      classe('exao/pendule.md', 'Le pendule', `## Le programme\n\n${bloc(ids[0])}`),
    ],
    lab: [],
    rubriqueDe: rubriques({
      entrees: [{ cle: 'classe', rubriques: [{ cle: 'exao', programmes: ids }] }],
    }),
  });
  const C = 'https://wiki.steami.cc/docs/software/pour-la-classe';
  assert.deepEqual(r['exao/pendule'], {
    url: `${C}/exao/pendule#le-programme`,
    page: 'Le pendule',
    site: 'wiki STeaMi',
  });
  assert.deepEqual(r['exao/seul'], { url: `${C}/exao`, page: 'ExAO', site: 'wiki STeaMi' });
});

test('rubriques: folder of each group, the variants with their program', () => {
  const places = rubriques({
    entrees: [
      { cle: 'apprendre', rubriques: [{ cle: 'premiers', programmes: ['io/led'] }] },
      { cle: 'projet', rubriques: [{ cle: 'jeux', programmes: ['activites/x'] }] },
    ],
    variantes: { 'activites/x-radio': 'activites/x' },
  });
  assert.equal(places.get('io/led'), 'apprendre/premiers-programmes');
  assert.equal(places.get('activites/x-radio'), 'projets/jeux');
});

test('an invalid id is refused before an address is built', () => {
  for (const id of ['../x/y', 'a/b/c', 'A/b', 'a', 'a/b?x', 'a//b']) {
    assert.throws(() => resoudre([id], []), /invalid example id/, id);
  }
});

const entrees = {
  'a/x': { url: 'https://w/p#ancre', page: 'P', site: 'wiki STeaMi' },
  'a/y': { url: 'https://w/p#autre', page: 'P', site: 'wiki STeaMi' },
};

test('verifierPages: one request per page, anchors checked', async () => {
  const appels = [];
  const recuperer = async (url) => {
    appels.push(url);
    return { status: 200, text: async () => '<h2 id="ancre">x</h2><h2 id="autre">y</h2>' };
  };
  await verifierPages(entrees, { recuperer });
  assert.deepEqual(appels, ['https://w/p']);
});

test('verifierPages: a missing anchor fails', async () => {
  const recuperer = async () => ({ status: 200, text: async () => '<h2 id="ancre">x</h2>' });
  await assert.rejects(verifierPages(entrees, { recuperer }), /a\/y.*autre/);
});

test('verifierPages: a failing page is retried once, then fails', async () => {
  let n = 0;
  const recuperer = async () => {
    n += 1;
    return { status: 500, text: async () => '' };
  };
  await assert.rejects(verifierPages(entrees, { recuperer }), /500/);
  assert.equal(n, 2);
});

test('verifierPages: a page that answers on the second try passes', async () => {
  let n = 0;
  const recuperer = async () => {
    n += 1;
    if (n === 1) throw new Error('reset');
    return { status: 200, text: async () => '<h2 id="ancre"></h2><h2 id="autre"></h2>' };
  };
  await verifierPages(entrees, { recuperer });
  assert.equal(n, 2);
});

test('under the title of the page, no anchor', () => {
  const r = resoudre(
    ['capteurs/a'],
    [page('capteurs/a.md', 'Capteur A', `# Titre long du capteur\n\n${bloc('capteurs/a')}`)],
  );
  assert.deepEqual(r['capteurs/a'], {
    url: `${W}/capteurs/a`,
    page: 'Capteur A',
    site: 'wiki STeaMi',
  });
});

test('an anchor written by hand may have accents', () => {
  const titre =
    '## Aller plus loin : les pilotes partagés {#aller-plus-loin--les-drivers-partagés}';
  const { 'capteurs/a': lue } = resoudre(
    ['capteurs/a'],
    [page('capteurs/a.md', 'Capteur A', `${titre}\n\n${bloc('capteurs/a')}`)],
  );
  assert.equal(lue.url, `${W}/capteurs/a#aller-plus-loin--les-drivers-partagés`);
  assert.equal(lue.page, 'Aller plus loin : les pilotes partagés');
});

test('a heading with an explicit anchor does not use up a slug', () => {
  const r = resoudre(
    ['capteurs/a'],
    [page('capteurs/a.md', 'Capteur A', `## Mesure {#m}\n\n## Mesure\n\n${bloc('capteurs/a')}`)],
  );
  assert.equal(r['capteurs/a'].url, `${W}/capteurs/a#mesure`);
});
