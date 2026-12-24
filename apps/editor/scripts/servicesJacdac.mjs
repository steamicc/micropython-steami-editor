// The table of the Jacdac services for the extensions of the simulator,
// src/simulateur/extensions/servicesJacdac.json: what the specification of Jacdac
// (https://github.com/microsoft/jacdac, dist/services.json at the commit below) says of each
// service, without its texts. It is versioned: that repository is archived.
//
//   node scripts/servicesJacdac.mjs [<services.json>]             writes the table
//   node scripts/servicesJacdac.mjs --verifier [<services.json>]  says whether it is up to date
//
// Without a file, it is downloaded.
//
// { origine: { depot, commit, licence }, services: { servo: [class, [[kind, name, number, format,
// optional, first value?], ...]] } }. kind: 'const', 'ro' or 'rw' for a register, 'event', or
// 'command'. format: as packFormat there, 'i16.16' or 'u16 u16', '' without a value; a field that is
// true or false is written bool.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const DEPOT = 'https://github.com/microsoft/jacdac';
const COMMIT = '0c480fa7d79025f23ec18fd5bcb2f48b3b3056c6';
const SHA256 = '2aeab2951d4faade61e491b86d3335710f19b8a2606e60ba593591bbac931f2b';
const SOURCE = `https://raw.githubusercontent.com/microsoft/jacdac/${COMMIT}/dist/services.json`;
const LICENCE = 'MIT, Copyright (c) Microsoft Corporation: vendor/LICENSE-jacdac';

export const SORTIE = new URL('../src/simulateur/extensions/servicesJacdac.json', import.meta.url);

const GENRES = ['const', 'ro', 'rw', 'event', 'command'];

function formatDe({ name, packFormat = '', fields }, service) {
  const types = fields.map(({ type }) => type);
  // r: is no field, it says that what follows is repeated.
  const format = packFormat.replace(/[^ ]+/g, (mot) => {
    if (mot === 'r:') return mot;
    return types.shift() === 'bool' ? 'bool' : mot;
  });
  const champs = packFormat.split(' ').filter((mot) => mot && mot !== 'r:').length;
  if (champs !== fields.length) {
    throw new Error(`${service}.${name}: ${packFormat} for ${fields.length} fields`);
  }
  return format;
}

function ligneDe(paquet, service) {
  const { kind, name, identifier, optional = false, fields } = paquet;
  const depart = fields.length === 1 ? fields[0].defaultValue : undefined;
  const valeur = fields[0]?.type === 'bool' ? Boolean(depart) : depart;
  return [
    ...[kind, name, identifier, formatDe(paquet, service), optional],
    ...(depart === undefined ? [] : [valeur]),
  ];
}

// lus: services.json.
export const reduire = (lus) =>
  Object.fromEntries(
    lus
      .filter(({ shortId, status }) => !shortId.startsWith('_') && status !== 'deprecated')
      .map(({ shortId, classIdentifier, packets }) => [
        shortId,
        [
          classIdentifier,
          packets.filter(({ kind }) => GENRES.includes(kind)).map((p) => ligneDe(p, shortId)),
        ],
      ]),
  );

// As Prettier writes it, a register or an event on a line.
export function ecrireTable(services) {
  const origine = JSON.stringify({ depot: DEPOT, commit: COMMIT, licence: LICENCE }, null, 2);
  const ligne = (valeurs) => `        [${valeurs.map((v) => JSON.stringify(v)).join(', ')}]`;
  const blocs = Object.entries(services).map(
    ([nom, [classe, lignes]]) =>
      `    ${JSON.stringify(nom)}: [\n      ${classe},\n      [\n${lignes.map(ligne).join(',\n')}\n      ]\n    ]`,
  );
  return `{\n  "origine": ${origine.replaceAll('\n', '\n  ')},\n  "services": {\n${blocs.join(',\n')}\n  }\n}\n`;
}

async function telecharger() {
  const reponse = await fetch(SOURCE);
  if (!reponse.ok) throw new Error(`${SOURCE}: ${reponse.status}`);
  return Buffer.from(await reponse.arrayBuffer());
}

async function principal() {
  const verifier = process.argv[2] === '--verifier';
  const fichier = process.argv[verifier ? 3 : 2];
  const octets = fichier ? await readFile(fichier) : await telecharger();
  if (createHash('sha256').update(octets).digest('hex') !== SHA256) {
    throw new Error(`it is not dist/services.json of ${DEPOT} at ${COMMIT}`);
  }
  const table = ecrireTable(reduire(JSON.parse(octets)));
  if (!verifier) await writeFile(SORTIE, table);
  else if (table !== (await readFile(SORTIE, 'utf8'))) {
    throw new Error('servicesJacdac.json differs from what this script writes: run it again');
  }
  console.log(`jacdac services: ${verifier ? 'up to date' : 'written'}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  principal().catch((err) => {
    console.error(`jacdac services: ${err.message}`);
    process.exit(1);
  });
}
