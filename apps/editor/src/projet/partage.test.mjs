import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TEXTES } from '../textes/fr.mjs';
import {
  decoderPartage,
  encoderPartage,
  ErreurPartage,
  fragmentDeLien,
  LIMITE_LIEN,
  lireLienDeAdresse,
  retirerFragment,
} from './partage.mjs';

const base64url = (texte) => Buffer.from(texte).toString('base64url');

async function comprimer(objet) {
  const flux = new Blob([JSON.stringify(objet)])
    .stream()
    .pipeThrough(new CompressionStream('deflate-raw'));
  return `projet=${Buffer.from(await new Response(flux).arrayBuffer()).toString('base64url')}`;
}

const projet = {
  id: 'x',
  nom: 'Météo 🌡',
  fichiers: [
    { nom: 'main.py', contenu: 'print("21,5 °C")\n# é 🌡\n' },
    { nom: 'capteurs.py', contenu: 'def lire():\n    return 1\n' },
  ],
  modifieLe: 1,
};

test('a project makes the round trip through a link, accents and emoji included', async () => {
  const fragment = await encoderPartage(projet);
  const lu = await decoderPartage(fragment);
  assert.equal(lu.nom, projet.nom);
  assert.deepEqual(lu.fichiers, projet.fichiers);
});

test('the fragment only holds URL-safe characters', async () => {
  const fragment = await encoderPartage(projet);
  assert.ok(fragment.startsWith('projet='));
  assert.match(fragment.slice('projet='.length), /^[A-Za-z0-9_=-]+$/);
});

test('a leading # is accepted', async () => {
  const fragment = await encoderPartage(projet);
  assert.equal((await decoderPartage(`#${fragment}`)).nom, projet.nom);
});

test('a malformed fragment raises ErreurPartage with the unreadable message', async () => {
  for (const mauvais of [
    'projet=@@@',
    `projet=${base64url('pas du deflate')}`,
    'projet=',
    'autre=abc',
    '',
    undefined,
  ]) {
    await assert.rejects(
      decoderPartage(mauvais),
      (e) => e instanceof ErreurPartage && e.message === TEXTES.lienIllisible,
      String(mauvais),
    );
  }
});

test('valid JSON of another shape is unreadable too', async () => {
  for (const objet of [
    { v: 1, nom: 'x', fichiers: 'non' },
    { v: 1, nom: 3, fichiers: [['main.py', '']] },
    { v: 1, nom: 'x', fichiers: [['main.py', 3]] },
    { v: 1, nom: 'x', fichiers: [['../evil.py', '']] },
    {
      v: 1,
      nom: 'x',
      fichiers: [
        ['a.py', ''],
        ['A.py', ''],
      ],
    },
    { nom: 'x', fichiers: [['main.py', '']] },
    [],
    null,
  ]) {
    await assert.rejects(
      decoderPartage(await comprimer(objet)),
      (e) => e instanceof ErreurPartage && e.message === TEXTES.lienIllisible,
      JSON.stringify(objet),
    );
  }
});

test('another version of the format is refused with its own message', async () => {
  await assert.rejects(
    decoderPartage(await comprimer({ v: 2, nom: 'x', fichiers: [['main.py', '']] })),
    (e) => e instanceof ErreurPartage && e.message === TEXTES.lienVersionInconnue,
  );
});

test('a link without main.py gets an empty one, first', async () => {
  const lu = await decoderPartage(await comprimer({ v: 1, nom: 'x', fichiers: [['b.py', 'b']] }));
  assert.deepEqual(lu.fichiers, [
    { nom: 'main.py', contenu: '' },
    { nom: 'b.py', contenu: 'b' },
  ]);
});

test('a link never brings boot.py in: it is left out and listed, the rest opens', async () => {
  const fichiers = [
    ['main.py', 'a'],
    ['BOOT.PY', 'b'],
    ['capteurs.py', 'd'],
  ];
  const lu = await decoderPartage(await comprimer({ v: 1, nom: 'x', fichiers }));
  assert.deepEqual(lu.fichiers, [
    { nom: 'main.py', contenu: 'a' },
    { nom: 'capteurs.py', contenu: 'd' },
  ]);
  assert.deepEqual(lu.ignores, ['BOOT.PY']);
  assert.deepEqual((await decoderPartage(await encoderPartage(projet))).ignores, []);

  const { location, history } = fauxAdresse(
    `#${await comprimer({ v: 1, nom: 'x', fichiers: [['boot.py', 'b']] })}`,
  );
  const r = await lireLienDeAdresse(location, history);
  assert.deepEqual(r.projet.fichiers, [{ nom: 'main.py', contenu: '' }]);
  assert.deepEqual(r.ignores, ['boot.py']);
});

test('a link that unpacks to more than 1 MB is refused', async () => {
  const bombe = await comprimer({
    v: 1,
    nom: 'x',
    fichiers: [['main.py', 'a'.repeat(3 * 1024 * 1024)]],
  });
  assert.ok(bombe.length < 10_000, 'a few kilobytes of link');
  await assert.rejects(decoderPartage(bombe), ErreurPartage);
});

test('a project of 200 KB of random text is longer than the link limit', async () => {
  let graine = 42;
  const alea = () => {
    graine = (graine * 1103515245 + 12345) & 0x7fffffff;
    return graine;
  };
  let texte = '';
  for (let i = 0; i < 200_000; i += 1) texte += String.fromCharCode(33 + (alea() % 90));
  const fragment = await encoderPartage({
    ...projet,
    fichiers: [{ nom: 'main.py', contenu: texte }],
  });
  assert.ok(fragment.length > LIMITE_LIEN);
  assert.equal(LIMITE_LIEN, 8000);
  // A link this long was not made by the editor: it is not even unpacked.
  await assert.rejects(decoderPartage(fragment), ErreurPartage);
});

test('a short project fits under the limit', async () => {
  assert.ok((await encoderPartage(projet)).length < LIMITE_LIEN);
});

test('fragmentDeLien only recognises #projet=', () => {
  assert.equal(fragmentDeLien('#projet=abc'), 'projet=abc');
  assert.equal(fragmentDeLien('projet=abc'), 'projet=abc');
  assert.equal(fragmentDeLien('#autre'), null);
  assert.equal(fragmentDeLien(''), null);
  assert.equal(fragmentDeLien(undefined), null);
});

function fauxAdresse(hash) {
  const appels = [];
  return {
    appels,
    location: { hash, pathname: '/', search: '?a=1' },
    history: { state: null, replaceState: (...args) => appels.push(args) },
  };
}

test('the fragment is removed from the address, and the project gets a shared name', async () => {
  const { location, history, appels } = fauxAdresse(`#${await encoderPartage(projet)}`);
  const r = await lireLienDeAdresse(location, history);
  assert.equal(r.projet.nom, 'Météo 🌡 (partagé)');
  assert.deepEqual(r.projet.fichiers, projet.fichiers);
  assert.deepEqual(appels, [[null, '', '/?a=1']]);
});

test('an unreadable link gives a message, and the fragment is removed all the same', async () => {
  const { location, history, appels } = fauxAdresse('#projet=@@@');
  const r = await lireLienDeAdresse(location, history);
  assert.equal(r.erreur, TEXTES.lienIllisible);
  assert.equal(r.projet, undefined);
  assert.equal(appels.length, 1);
});

test('an address without link is left alone', async () => {
  const { location, history, appels } = fauxAdresse('#ailleurs');
  assert.equal(await lireLienDeAdresse(location, history), null);
  assert.equal(appels.length, 0);
  retirerFragment({ hash: '', pathname: '/', search: '' }, history);
  assert.equal(appels.length, 0);
});

const illisible = (e) => e instanceof ErreurPartage && e.message === TEXTES.lienIllisible;

test('a fragment longer than twice the limit is refused before unpacking', async () => {
  await assert.rejects(decoderPartage(`projet=${'A'.repeat(2 * LIMITE_LIEN)}`), illisible);
});

test('more than 50 files, a name over 100 characters, or over 1 MB of text are refused', async () => {
  const fichiers = (n) =>
    Array.from({ length: n }, (_, i) => [i === 0 ? 'main.py' : `f${i}.py`, '']);
  assert.equal(
    (await decoderPartage(await comprimer({ v: 1, nom: 'x', fichiers: fichiers(50) }))).fichiers
      .length,
    50,
  );
  await assert.rejects(
    decoderPartage(await comprimer({ v: 1, nom: 'x', fichiers: fichiers(51) })),
    illisible,
  );
  await assert.rejects(
    decoderPartage(await comprimer({ v: 1, nom: 'n'.repeat(101), fichiers: fichiers(1) })),
    illisible,
  );
  assert.equal(
    (await decoderPartage(await comprimer({ v: 1, nom: 'n'.repeat(100), fichiers: fichiers(1) })))
      .nom.length,
    100,
  );
  const moitie = 'a'.repeat(600 * 1024);
  await assert.rejects(
    decoderPartage(
      await comprimer({
        v: 1,
        nom: 'x',
        fichiers: [
          ['main.py', moitie],
          ['b.py', moitie],
        ],
      }),
    ),
    illisible,
  );
});

test('the name of a link is trimmed, and an empty one becomes the default', async () => {
  const lu = await decoderPartage(
    await comprimer({ v: 1, nom: '  Mon projet ', fichiers: [['main.py', '']] }),
  );
  assert.equal(lu.nom, 'Mon projet');
  const vide = await decoderPartage(
    await comprimer({ v: 1, nom: '   ', fichiers: [['main.py', '']] }),
  );
  assert.equal(vide.nom, TEXTES.projetSansNom);
});

test('duplicates are found quickly, even among 50 names', async () => {
  const doublons = [['main.py', '']];
  for (let i = 1; i < 49; i += 1) doublons.push([`f${i}.py`, '']);
  doublons.push(['F1.PY'.replace('PY', 'py'), '']);
  await assert.rejects(
    decoderPartage(await comprimer({ v: 1, nom: 'x', fichiers: doublons })),
    illisible,
  );
});

test('no link is made for a project the receiver would refuse', async () => {
  const trop = {
    ...projet,
    fichiers: Array.from({ length: 51 }, (_, i) => ({
      nom: i ? `f${i}.py` : 'main.py',
      contenu: '',
    })),
  };
  await assert.rejects(encoderPartage(trop), (e) => e.message === TEXTES.lienTropLong);
  await assert.rejects(encoderPartage({ ...projet, nom: 'n'.repeat(101) }), ErreurPartage);
  const gros = { ...projet, fichiers: [{ nom: 'main.py', contenu: 'a'.repeat(1024 * 1024 + 1) }] };
  await assert.rejects(encoderPartage(gros), ErreurPartage);
});
