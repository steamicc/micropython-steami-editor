// What the harness gives to an extension (extensions/harnais.js) is what the repository of the
// extensions says to its authors: interface.json there, which its documentation and its fake api
// follow too. The same file, brought by scripts/extensions.mjs in public/extensions/. All that it
// says is in the editor, which may have more only when the file is of an older version than its own.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test, { after } from 'node:test';
import { lireVersionsInterface } from '../../scripts/extensions.mjs';
import { creerAppareil } from './extensions/appareil.mjs';
import { lirePanneau } from './extensions/controle.mjs';
import {
  DROITS,
  brancherRadio,
  fermerPieces,
  ouvrirPiece,
  poserCarte,
} from './extensions/piece.banc.mjs';

after(fermerPieces);

const INTERFACE = JSON.parse(
  await readFile(new URL('../../public/extensions/interface.json', import.meta.url), 'utf8'),
);

const PLUS_ANCIENNE = INTERFACE.version < Math.max(...(await lireVersionsInterface()));

function verifier(quoi, editeur, attendus) {
  const communs = PLUS_ANCIENNE ? editeur.filter((nom) => attendus.includes(nom)) : editeur;
  assert.deepEqual(communs.sort(), attendus, quoi);
}

// The interface 1 does not read the last field.
const ENTETE = `interface: ${INTERFACE.version}, nom: 'Contrat', branchements: ['radio']`;

test('the api of the harness is that of interface.json', async () => {
  const canal = () => new BroadcastChannel('contrat-essai');
  const carte = poserCarte({ '181a': { '2a6e': DROITS.lire } }, { canal: canal() });
  const { branchements } = brancherRadio({ canal: canal(), adresseCarte: carte.adresse });
  const code = `export default { ${ENTETE}, async demarrer({ ...api }) {
    api.panneau.decrire([{ type: 'journal', id: 'j', nom: 'J' }]);
    api.lien = await api.radio.connecter(api.radio.adresseCarte);
    for (const [partie, contenu] of Object.entries(api)) {
      api.panneau.ajouter('j', { de: partie, texte: Object.keys(contenu).sort().join() });
    }
  } };`;
  const appareil = creerAppareil({ branchements, code, ouvrirPiece });
  try {
    for (let i = 0; i < 500 && appareil.messages('j').length < 4; i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.equal(appareil.arret, null);
    const parties = new Map(appareil.messages('j').map((m) => [m.de, m.texte.split(',')]));
    for (const partie of ['radio', 'panneau', 'programme', 'lien']) {
      verifier(partie, parties.get(partie), INTERFACE[partie]);
    }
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

// Its frames are those of the library: valeurs.essai.mjs asks it for them.
test('the values are announced as interface.json says', async () => {
  const code = `export default { ${ENTETE}, demarrer({ panneau, radio }) {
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
