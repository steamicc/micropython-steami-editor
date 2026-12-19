// The real process, with its real output.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { empreinteDuJeton } from './copies.mjs';

const PRINCIPAL = fileURLToPath(new URL('principal.mjs', import.meta.url));
const ID = '0123456789abcdef0123456789abcdef';
const JETON = 'fedcba9876543210fedcba9876543210';
const IP = '203.0.113.7';

function lancer(t, env) {
  const processus = spawn(process.execPath, [PRINCIPAL], { env: { PORT: '0', ...env } });
  t.after(() => processus.kill('SIGKILL'));
  const sortie = { texte: '' };
  for (const flux of [processus.stdout, processus.stderr]) {
    flux.setEncoding('utf8').on('data', (d) => (sortie.texte += d));
  }
  const fin = once(processus, 'close');
  return { processus, sortie, fin };
}

// Bounded: an endless loop would keep the test process alive.
async function jusqua(condition) {
  const limite = Date.now() + 5000;
  while (!(await condition())) {
    assert.ok(Date.now() < limite, 'condition never met');
    await new Promise((suite) => setTimeout(suite, 5));
  }
}

async function demarrer(t, env) {
  const service = lancer(t, env);
  const port = () => service.sortie.texte.match(/port (\d+)/)?.[1];
  await jusqua(port);
  const base = `http://127.0.0.1:${port()}`;
  const pret = async () => (await (await fetch(`${base}/sante`)).json()).pret;
  const appeler = async (method, headers, body) => {
    const reponse = await fetch(`${base}/v1/copies/${ID}`, {
      method,
      headers: { 'X-Real-IP': IP, ...headers },
      body,
    });
    await reponse.arrayBuffer();
    return reponse.status;
  };
  const ranger = () =>
    appeler('PUT', { 'X-Empreinte-Jeton': empreinteDuJeton(JETON) }, new Uint8Array(40));
  const supprimer = () => appeler('DELETE', { Authorization: `Bearer ${JETON}` });
  return { ...service, port: Number(port()), pret, ranger, lire: () => appeler('GET'), supprimer };
}

function verifierDiscretion({ texte }) {
  for (const interdit of [ID, JETON, IP, '127.0.0.1', '::1', '/v1', 'copies/', 'SECRET']) {
    assert.ok(!texte.includes(interdit), `${interdit} dans : ${texte}`);
  }
}

test('memory store: whole path, quiet log, clean stop on SIGTERM', async (t) => {
  const service = await demarrer(t, { STOCKAGE: 'memoire' });
  await jusqua(service.pret);
  assert.equal(await service.ranger(), 201);
  assert.equal(await service.lire(), 200);
  assert.equal(await service.supprimer(), 204);
  assert.equal(await service.lire(), 410);
  service.processus.kill('SIGTERM');
  assert.deepEqual(await service.fin, [0, null]);
  verifierDiscretion(service.sortie);
  const lignes = service.sortie.texte.trim().split('\n');
  assert.equal(lignes.length, 3, service.sortie.texte);
  assert.match(lignes[0], /ATTENTION.*mémoire/);
  assert.match(lignes[1], /démarré/);
  assert.match(lignes[2], /arrêté/);
});

test('CREATIONS=fermees reaches the server, and the log says it', async (t) => {
  const service = await demarrer(t, { STOCKAGE: 'memoire', CREATIONS: 'fermees' });
  await jusqua(service.pret);
  assert.equal(await service.ranger(), 507);
  assert.equal(await service.lire(), 404);
  assert.match(service.sortie.texte, /créations fermées/);
});

test('s3 store that fails and names the object: 503, quiet log', async (t) => {
  let listes = 0;
  const s3 = http.createServer((requete, reponse) => {
    requete.resume();
    const liste = requete.url.includes('list-type=2');
    if (liste) listes += 1;
    // The first listing fails too: the service must try again by itself.
    if (liste && listes > 1) {
      reponse.end('<ListBucketResult><IsTruncated>false</IsTruncated></ListBucketResult>');
      return;
    }
    reponse.writeHead(500).end(`<Error><Key>copies/${ID}</Key><IP>${IP}</IP></Error>`);
  });
  s3.listen(0, '127.0.0.1');
  await once(s3, 'listening');
  t.after(() => s3.close());
  const service = await demarrer(t, {
    S3_ADRESSE: `http://127.0.0.1:${s3.address().port}`,
    S3_REGION: 'test',
    S3_SEAU: 'seau',
    S3_ACCES: 'ACCES',
    S3_SECRET: 'SECRET',
  });
  assert.equal(await service.lire(), 503);
  await jusqua(service.pret);
  assert.equal(await service.ranger(), 503);
  assert.equal(await service.supprimer(), 503);
  service.processus.kill('SIGTERM');
  assert.deepEqual(await service.fin, [0, null]);
  verifierDiscretion(service.sortie);
  const pannes = service.sortie.texte.match(/stockage en panne : \w+, 500/g).sort();
  assert.deepEqual(pannes, [
    'stockage en panne : creer, 500',
    'stockage en panne : lire, 500',
    'stockage en panne : lire, 500',
    'stockage en panne : lister, 500',
  ]);
});

test('a missing S3 variable stops the start with its name', async (t) => {
  const { sortie, fin } = lancer(t, { S3_ADRESSE: 'https://s3.exemple.fr', S3_REGION: 'fr-par' });
  assert.deepEqual(await fin, [1, null]);
  assert.match(sortie.texte, /^[^\n]*S3_SEAU[^\n]*\n$/);
});

test('SIGTERM with a request in progress: it is served, then the process ends', async (t) => {
  const service = await demarrer(t, { STOCKAGE: 'memoire' });
  await jusqua(service.pret);
  const prise = net.connect(service.port, '127.0.0.1');
  t.after(() => prise.destroy());
  let recu = '';
  prise.on('data', (d) => (recu += d));
  prise.write(
    `PUT /v1/copies/${ID} HTTP/1.1\r\nHost: x\r\nContent-Length: 40\r\n` +
      `X-Empreinte-Jeton: ${empreinteDuJeton(JETON)}\r\n\r\n${'x'.repeat(20)}`,
  );
  // An answer on another connection: the process has seen the PUT by then.
  await service.lire();
  service.processus.kill('SIGTERM');
  const refusee = () =>
    new Promise((suite) => {
      const essai = net.connect(service.port, '127.0.0.1');
      essai.on('connect', () => (essai.destroy(), suite(false)));
      essai.on('error', () => suite(true));
    });
  await jusqua(refusee);
  const debut = Date.now();
  prise.write('x'.repeat(20));
  assert.deepEqual(await service.fin, [0, null]);
  assert.ok(Date.now() - debut < 3000);
  assert.match(recu, /^HTTP\/1\.1 201 /);
  assert.match(recu, /\r\nConnection: close\r\n/i);
});
