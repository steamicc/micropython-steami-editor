// What the harness gives to an extension (extensions/harnais.js) is what the repository of the
// extensions says to its authors: interface.json there, which its documentation and its fake api
// follow too. The same file, brought by scripts/extensions.mjs in public/extensions/. All that it
// says is in the editor, which may have more only when the file is of an older version than its own.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test, { after } from 'node:test';
import { lireVersionsInterface } from '../../scripts/extensions.mjs';
import { creerAppareil } from './extensions/appareil.mjs';
import { BRANCHEMENTS_CONNUS, Refus, lirePanneau } from './extensions/controle.mjs';
import { EXEMPLES_JACDAC } from './extensions/formats.banc.mjs';
import {
  DROITS,
  brancherRadio,
  creerBranchementJacdac,
  fermerPieces,
  ouvrirPiece,
  poserCarte,
} from './extensions/piece.banc.mjs';
import { creerModulesExternes } from './modulesExternes.mjs';

after(fermerPieces);

const INTERFACE = JSON.parse(
  await readFile(new URL('../../public/extensions/interface.json', import.meta.url), 'utf8'),
);

const PLUS_ANCIENNE = INTERFACE.version < Math.max(...(await lireVersionsInterface()));

// A file of version 1 names no connection: there was only the radio, and nothing of Jacdac to compare.
const BRANCHEMENTS = INTERFACE.branchements ?? ['radio'];
const JACDAC = BRANCHEMENTS.includes('jacdac');

function verifier(quoi, editeur, attendus) {
  const communs = PLUS_ANCIENNE ? editeur.filter((nom) => attendus.includes(nom)) : editeur;
  assert.deepEqual([...communs].sort(), [...attendus].sort(), quoi);
}

const entete = (...branchements) =>
  `interface: ${INTERFACE.version}, nom: 'Contrat', branchements: ${JSON.stringify(branchements)}`;

// The connection to the Jacdac modules of a page where no program runs.
function brancherJacdac() {
  const externes = creerModulesExternes({
    memoire: { deposerModules() {}, annulerModules() {} },
  });
  return { externes, jacdac: creerBranchementJacdac({ externes }) };
}

test('the connections are those of interface.json', () => {
  verifier('branchements', BRANCHEMENTS_CONNUS, BRANCHEMENTS);
});

test('the api of the harness is that of interface.json', async () => {
  const canal = () => new BroadcastChannel('contrat-essai');
  const carte = poserCarte({ '181a': { '2a6e': DROITS.lire } }, { canal: canal() });
  const { branchements } = brancherRadio({ canal: canal(), adresseCarte: carte.adresse });
  const { jacdac } = brancherJacdac();
  const code = `export default { ${entete('radio', ...(JACDAC ? ['jacdac'] : []))}, async demarrer({ ...api }) {
    api.panneau.decrire([{ type: 'journal', id: 'j', nom: 'J' }]);
    api.lien = await api.radio.connecter(api.radio.adresseCarte);
    if (api.jacdac) {
      api.module = api.jacdac.brancher({ services: ['servo'] });
      [api.service] = api.module.services;
    }
    for (const [partie, contenu] of Object.entries(api)) {
      api.panneau.ajouter('j', { de: partie, texte: Object.keys(contenu).sort().join() });
    }
  } };`;
  const appareil = creerAppareil({ branchements: { ...branchements, jacdac }, code, ouvrirPiece });
  try {
    await appareil.demarree;
    assert.equal(appareil.arret, null);
    const parties = new Map(appareil.messages('j').map((m) => [m.de, m.texte.split(',')]));
    // The rest of the file: the other tests. A part that nothing here knows is not left out.
    const ailleurs = ['version', 'branchements', 'controles', 'valeurs', 'formats', 'panneaux'];
    const attendues = Object.keys(INTERFACE).filter((nom) => !ailleurs.includes(nom));
    verifier('parties', [...parties.keys()], attendues);
    for (const partie of attendues) verifier(partie, parties.get(partie), INTERFACE[partie]);
  } finally {
    appareil.fermer();
    carte.fermer();
  }
});

test('the controls are those of interface.json', () => {
  assert.throws(
    () => lirePanneau([{ type: '?', id: 'a' }]),
    ({ message }) => {
      const connus = message.split(' : ')[1].replace(' sont possibles', '').split(', ');
      verifier('controles', connus, INTERFACE.controles);
      return true;
    },
  );
});

// refus: null, or the sentence that the author reads. A Uint8Array is written { "octets": [...] }.
test('the controls of interface.json: accepted and refused alike', () => {
  const enOctets = (_, v) => (Array.isArray(v?.octets) ? Uint8Array.from(v.octets) : v);
  for (const { controle, refus } of INTERFACE.panneaux) {
    let dit = null;
    try {
      lirePanneau([JSON.parse(JSON.stringify(controle), enOctets)]);
    } catch (e) {
      if (!(e instanceof Refus)) throw e;
      dit = e.message;
    }
    assert.equal(dit, refus, JSON.stringify(controle));
  }
  const acceptes = INTERFACE.panneaux.filter(({ refus }) => refus === null);
  const types = new Set(acceptes.map(({ controle }) => controle.type));
  for (const type of ['touche', 'leds']) assert.ok(types.has(type), `no accepted ${type}`);
});

// Its frames are those of the library: valeurs.essai.mjs asks it for them.
test('the values are announced as interface.json says', async () => {
  const code = `export default { ${entete('radio')}, demarrer({ panneau, radio }) {
    panneau.decrire([{ type: 'champ', id: 'c', nom: 'C', bouton: 'B', action(texte) {
      radio.annoncerValeur(...JSON.parse(texte));
    } }]);
  } };`;
  const { radio, branchements } = brancherRadio({
    ...{ canal: new BroadcastChannel('contrat-valeurs'), adresseCarte: 'x' },
  });
  let annonce = null;
  const { agir } = radio;
  radio.agir = (fn) =>
    agir((ble) => {
      const resultat = fn(ble);
      annonce = ble.annonce && Buffer.from(ble.annonce.adv).toString('hex');
      return resultat;
    });
  const appareil = creerAppareil({ branchements, code, ouvrirPiece });
  const attendre = async (condition) => {
    for (let i = 0; i < 500 && !condition(); i++) await new Promise((r) => setTimeout(r, 10));
  };
  try {
    await attendre(() => appareil.controles.length === 1);
    for (const { nom, valeur, octets } of INTERFACE.valeurs) {
      appareil.agir('c', JSON.stringify([nom, valeur]));
      await attendre(() => annonce === octets);
      assert.equal(annonce, octets, `${nom} ${valeur}`);
    }
  } finally {
    appareil.fermer();
  }
});

// The bytes that the program reads, and the value again in the extension. extensions/jacdac.test.mjs
// plays a copy of these examples: it runs without public/extensions/.
test('the formats of the jacdac modules are those of interface.json', async (t) => {
  if (!JACDAC) return t.skip('interface.json has no jacdac connection');
  const textes = (exemples) => exemples.map((exemple) => JSON.stringify(exemple));
  verifier('formats', textes(EXEMPLES_JACDAC), textes(INTERFACE.formats));
  const { externes, jacdac } = brancherJacdac();
  const code = `export default { ${entete('jacdac')}, demarrer({ jacdac, panneau }) {
    const registres = ${JSON.stringify(INTERFACE.formats)}.map(({ format, valeur }, numero) =>
      ['r' + numero, { numero, format, valeur: valeur.octets ? Uint8Array.from(valeur.octets) : valeur }]);
    const { services: [service] } = jacdac.brancher({
      services: [{ classe: 1, registres: Object.fromEntries(registres) }] });
    panneau.decrire([{ type: 'journal', id: 'j', nom: 'J' }]);
    for (const [nom] of registres) {
      const lu = service.lire(nom);
      const texte = JSON.stringify(lu instanceof Uint8Array ? { octets: [...lu] } : lu);
      panneau.ajouter('j', { texte });
    }
  } };`;
  const appareil = creerAppareil({ branchements: { jacdac }, code, ouvrirPiece });
  try {
    await appareil.demarree;
    assert.equal(appareil.arret, null);
    const [{ registres }] = externes.etat()[0].services;
    const lus = appareil.messages('j').map(({ texte }) => JSON.parse(texte));
    assert.deepEqual([registres.length, lus.length], Array(2).fill(INTERFACE.formats.length));
    INTERFACE.formats.forEach(({ format, valeur, octets }, i) => {
      const quoi = `${format} ${JSON.stringify(valeur)}`;
      assert.equal(Buffer.from(registres[i][1]).toString('hex'), octets, quoi);
      // The only one that a format does not hold: written as the greatest one.
      const attendue = format === 'i1.15' && valeur === 1 ? 1 - 2 ** -15 : valeur;
      assert.deepEqual(lus[i], attendue, quoi);
    });
  } finally {
    appareil.fermer();
  }
});
