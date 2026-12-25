// The room of an extension under Node, for the tests: the same harness and the same messages in
// a worker of Node. It shuts nothing in: only the browser does (piece.js).
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { Worker } from 'node:worker_threads';
import { nomParDefaut } from '../air.mjs';
import { creerPair } from '../pair.mjs';
import { IRQ } from '../puces/gatt.mjs';
import { creerAppareil } from './appareil.mjs';
import { creerBranchementJacdac as creerJacdac } from './branchements/jacdac.mjs';
import { creerBranchementRadio } from './branchements/radio.mjs';

const HARNAIS = ['./harnais.js', './harnais.radio.js', './harnais.jacdac.js']
  .map((nom) => readFileSync(new URL(nom, import.meta.url), 'utf8'))
  .join('\n');

const VERS_LE_WEB = `
const { parentPort } = require('node:worker_threads');
globalThis.self = globalThis;
self.addEventListener = (type, fn) => process.on(
  type === 'error' ? 'uncaughtException' : 'unhandledRejection',
  (e) => fn({ error: e, reason: e, preventDefault() {} }),
);
self.importerExtension = (code) => {
  const url = 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
  return { url, module: import(url) };
};
parentPort.once('message', ({ harnais, port, ...data }) => {
  (0, eval)(harnais);
  self.onmessage({ data, ports: [port] });
});`;

const chargerTable = async () => {
  const url = new URL('./servicesJacdac.json', import.meta.url);
  return JSON.parse(await readFile(url, 'utf8')).services;
};
export const creerBranchementJacdac = (options) => creerJacdac({ chargerTable, ...options });

const ouvertes = new Set();

export function ouvrirPiece(depart) {
  const worker = new Worker(VERS_LE_WEB, { eval: true });
  ouvertes.add(worker);
  const { port1, port2 } = new MessageChannel();
  worker.postMessage({ harnais: HARNAIS, port: port2, ...depart }, [port2]);
  return {
    port: port1,
    fermer() {
      port1.close();
      ouvertes.delete(worker);
      worker.terminate();
    },
  };
}

// The rooms that a failed test left open.
export const fermerPieces = () => Promise.all([...ouvertes].map((worker) => worker.terminate()));

// The connections of a device, its radio being there before it is opened: a test looks at it.
export function brancherRadio({ canal, adresseCarte }) {
  const radio = creerPair({ canal });
  const options = { ouvrirCanal: () => canal, adresseCarte, ouvrirPair: () => radio };
  return { radio, branchements: { radio: creerBranchementRadio(options) } };
}

const DEMARRAGE_MS = 20_000;

function lireExtension(id) {
  const url = new URL(`../../../public/extensions/${id}.mjs`, import.meta.url);
  return readFile(url, 'utf8').catch(() => {
    throw new Error(`no extension ${id} in public/extensions/: see epinglage/extensions.json`);
  });
}

// Adds an extension of the site (public/extensions/, scripts/extensions.mjs) on the air of a
// board (nouvelAir() of ../banc.mjs), beside this board (adresseCarte) and its program, with its
// Jacdac modules among those of the page (externes, creerModulesExternes()), if they are given.
// code: the text of one that is not published. Its start is over, in demarrageMs at most (what it
// follows of the program has reached it), or an Error says why it is not. Gives { adresse, nom,
// appareil, fermer() }.
export async function poserAppareil(
  id,
  { air, adresseCarte, externes = null, fichiers, code = null, demarrageMs = DEMARRAGE_MS },
) {
  const texte = code ?? (await lireExtension(id));
  const ouvrirCanal = () => new BroadcastChannel(air);
  const branchements = {
    radio: creerBranchementRadio({ ouvrirCanal, adresseCarte }),
    ...(externes && { jacdac: creerBranchementJacdac({ externes }) }),
  };
  const appareil = creerAppareil({ branchements, code: texte, ouvrirPiece });
  appareil.programme(fichiers);
  const { fermer } = appareil;
  let minuterie;
  const limite = new Promise((resoudre) => (minuterie = setTimeout(resoudre, demarrageMs)));
  await Promise.race([appareil.demarree, limite]);
  clearTimeout(minuterie);
  const { arret, enDemarrage, adresse } = appareil;
  if (arret || enDemarrage) {
    fermer();
    const raison = arret
      ? (arret.detail ?? arret.cause)
      : `its start is not over after ${demarrageMs} ms`;
    throw new Error(`extension ${id}: ${raison}`);
  }
  return { adresse, nom: adresse && nomParDefaut(adresse), appareil, fermer };
}

// Flags of a characteristic (extmod/modbluetooth.h).
export const DROITS = Object.freeze({
  ...{ lire: 0x02, ecrireSansReponse: 0x04, ecrire: 0x08, notifier: 0x10, indiquer: 0x20 },
});
export const octetsUuid = (texte) =>
  Uint8Array.from(texte.replaceAll('-', '').match(/../g).reverse(), (o) => parseInt(o, 16));

// A board without an engine, that serves GATT on the air of nouvelAir(): services
// { '181a': { '2a6e': droits } }. It advertises until it is connected, and again after, as the
// examples do. Gives { adresse, radio, poignees: { '2a6e': handle }, ecrits: [[uuid, bytes]],
// connexions (since the start), ecrire(uuid, octets) (told to the subscribers), taire(),
// fermer() }.
export function poserCarte(services, { canal, adv = Uint8Array.of(2, 0x01, 0x06) }) {
  const radio = creerPair({ canal });
  const poignees = {};
  const carte = { radio, poignees, ecrits: [], connexions: 0, adresse: radio.adresse };
  const annoncer = () => radio.agir((ble) => ble.annoncer(50_000, adv, null, true));
  radio.agir((ble) => {
    ble.inscrire();
    for (const [service, siennes] of Object.entries(services)) {
      ble.gatt.service(octetsUuid(service));
      for (const [uuid, droits] of Object.entries(siennes)) {
        poignees[uuid] = ble.gatt.caracteristique(octetsUuid(uuid), droits);
        ble.gatt.reglerTampon(poignees[uuid], 600, false);
      }
    }
  });
  radio.ecouter(({ evenement, nombres }) => {
    if (evenement === IRQ.centralConnecte) carte.connexions += 1;
    if (evenement === IRQ.centralParti) annoncer();
    if (evenement !== IRQ.ecriture) return;
    const [uuid, poignee] = Object.entries(poignees).find(([, p]) => p === nombres[1]);
    radio.agir((ble) => carte.ecrits.push([uuid, [...ble.gatt.lireValeur(poignee)]]));
  });
  annoncer();
  return Object.assign(carte, {
    ecrire(uuid, octets) {
      radio.agir(({ gatt }) => {
        gatt.ecrireValeur(poignees[uuid], Uint8Array.from(octets));
        gatt.changer(poignees[uuid]);
        while (gatt.aPrevenir(poignees[uuid])) gatt.prevenir(poignees[uuid], false);
      });
    },
    taire: () => radio.agir((ble) => ble.annoncer(0, null)),
    fermer: () => radio.fermer(),
  });
}

// Those of creerAppareils() (../appareils.mjs), under Node.
export const modulesDeBanc = async () => ({
  ...{ creerBranchementRadio, creerBranchementJacdac, creerAppareil, ouvrirPiece },
});
