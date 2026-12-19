import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { extraireSlug, supprimerCopie } from './supprimer.mjs';
import { creerStockageMemoire } from '../src/stockageMemoire.mjs';
import { deriver } from '../../editor/src/partage/chiffrement.mjs';

const SLUG = 'AbCdEfGhIjKlMnOpQrStUv';
const LIEN = `https://python.steami.cc/#p=${SLUG}`;
const { id: ID } = await deriver(SLUG);

async function monter({ reponse = 'oui', stockage = creerStockageMemoire(), vide = false } = {}) {
  if (!vide) await stockage.creer(ID, new Uint8Array(1234), { etat: 'copie', empreinte: 'e' });
  const textes = [];
  const lancer = (lien = LIEN) =>
    supprimerCopie({
      lien,
      stockage,
      afficher: (texte) => textes.push(texte),
      demander: async (question) => {
        textes.push(question);
        return reponse;
      },
    });
  return { stockage, textes, lancer };
}

test('the slug is found in a link, in #p=... or alone, and nowhere else', () => {
  for (const texte of [LIEN, `#p=${SLUG}`, SLUG, ` ${LIEN}.\n`]) {
    assert.equal(extraireSlug(texte), SLUG, texte);
  }
  const autres = [
    '',
    undefined,
    SLUG.slice(1),
    `${LIEN}x`,
    `${SLUG}x`,
    'https://python.steami.cc/',
  ];
  for (const texte of autres) assert.equal(extraireSlug(texte), null, texte);
});

test('after "oui": the content is replaced by the mark; nothing secret is shown', async () => {
  const { stockage, textes, lancer } = await monter();
  assert.equal(await lancer(), true);
  const objet = await stockage.lire(ID);
  assert.deepEqual(objet.meta, { etat: 'supprimee' });
  assert.equal(objet.octets.length, 0);
  const sortie = textes.join('\n');
  assert.match(sortie, /1234 octets/);
  assert.match(sortie, new RegExp(new Date(objet.date).toISOString().slice(0, 10)));
  assert.ok(!sortie.includes(SLUG));
});

test('any other answer keeps the copy', async () => {
  for (const reponse of ['', 'o', 'non']) {
    const { stockage, lancer } = await monter({ reponse });
    assert.equal(await lancer(), false);
    assert.equal((await stockage.lire(ID)).meta.etat, 'copie');
  }
});

test('invalid link, absent copy, copy already deleted: says so, asks nothing', async () => {
  const invalide = await monter();
  assert.equal(await invalide.lancer('https://python.steami.cc/#p=court'), false);
  assert.match(invalide.textes.join(), /invalide/);
  const absente = await monter({ vide: true });
  assert.equal(await absente.lancer(), false);
  assert.match(absente.textes.join(), /Aucune copie/);
  const deux = await monter();
  await deux.lancer();
  deux.textes.length = 0;
  assert.equal(await deux.lancer(), true);
  assert.equal(deux.textes.length, 1);
  assert.match(deux.textes[0], /déjà supprimée/);
});

test('a copy renewed meanwhile is read again and deleted', async () => {
  const stockage = creerStockageMemoire();
  const { remplacer } = stockage;
  let renouvelee = false;
  stockage.remplacer = async (id, octets, meta, etag) => {
    if (!renouvelee) {
      renouvelee = true;
      const actuel = await stockage.lire(id);
      await remplacer(id, actuel.octets, actuel.meta, actuel.etag);
    }
    return remplacer(id, octets, meta, etag);
  };
  const { lancer } = await monter({ stockage });
  assert.equal(await lancer(), true);
  assert.equal((await stockage.lire(ID)).meta.etat, 'supprimee');
});

test('a store that always refuses: failure, said', async () => {
  const stockage = creerStockageMemoire();
  stockage.remplacer = async () => false;
  const { lancer, textes } = await monter({ stockage });
  assert.equal(await lancer(), false);
  assert.match(textes.at(-1), /relancer/);
});

test('the command reads its answer from a pipe, and a closed input is a refusal', async (t) => {
  const marques = [];
  const s3 = http.createServer((requete, reponse) => {
    requete.resume();
    if (requete.method === 'PUT') marques.push(requete.headers['x-amz-meta-etat']);
    reponse.setHeader('ETag', '"e1"');
    reponse.setHeader('Last-Modified', 'Sat, 19 Dec 2026 10:00:00 GMT');
    reponse.setHeader('x-amz-meta-etat', 'copie');
    reponse.end(requete.method === 'GET' ? 'contenu' : '');
  });
  s3.listen(0, '127.0.0.1');
  await once(s3, 'listening');
  t.after(() => s3.close());
  const env = {
    S3_ADRESSE: `http://127.0.0.1:${s3.address().port}`,
    S3_REGION: 'test',
    S3_SEAU: 'seau',
    S3_ACCES: 'ACCES',
    S3_SECRET: 'SECRET',
  };
  const commande = fileURLToPath(new URL('supprimer.mjs', import.meta.url));
  for (const [entree, code, attendues] of [
    ['', 1, []],
    ['non\n', 1, []],
    ['oui\n', 0, ['supprimee']],
  ]) {
    const processus = spawn(process.execPath, [commande, LIEN], { env });
    let sortie = '';
    for (const flux of [processus.stdout, processus.stderr]) flux.on('data', (d) => (sortie += d));
    processus.stdin.end(entree);
    const [obtenu] = await once(processus, 'close');
    assert.equal(obtenu, code, sortie);
    assert.match(sortie, code ? /Rien n’a été supprimé/ : /Copie supprimée/);
    assert.ok(!sortie.includes(SLUG));
    assert.deepEqual(marques, attendues);
  }
});
