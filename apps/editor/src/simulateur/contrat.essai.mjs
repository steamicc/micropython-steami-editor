// What the harness gives to an extension (extensions/harnais.js) is what the repository of the
// extensions says to its authors: interface.json there, which its documentation and its fake api
// follow too. The same file, brought by scripts/extensions.mjs in public/extensions/.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test, { after } from 'node:test';
import { creerAppareil } from './extensions/appareil.mjs';
import { lirePanneau } from './extensions/controle.mjs';
import { DROITS, fermerPieces, ouvrirPiece, poserCarte } from './extensions/piece.banc.mjs';
import { creerPair } from './pair.mjs';

after(fermerPieces);

const INTERFACE = JSON.parse(
  await readFile(new URL('../../public/extensions/interface.json', import.meta.url), 'utf8'),
);

test('the api of the harness is that of interface.json', async () => {
  const canal = () => new BroadcastChannel('contrat-essai');
  const radio = creerPair({ canal: canal() });
  const carte = poserCarte({ '181a': { '2a6e': DROITS.lire } }, { canal: canal() });
  const code = `export default { interface: ${INTERFACE.version}, nom: 'Contrat', async demarrer({ ...api }) {
    api.panneau.decrire([{ type: 'journal', id: 'j', nom: 'J' }]);
    api.lien = await api.radio.connecter(api.radio.adresseCarte);
    for (const [partie, contenu] of Object.entries(api)) {
      api.panneau.ajouter('j', { de: partie, texte: Object.keys(contenu).sort().join() });
    }
  } };`;
  const appareil = creerAppareil({ radio, adresseCarte: carte.adresse, code, ouvrirPiece });
  try {
    for (let i = 0; i < 500 && appareil.messages('j').length < 4; i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.equal(appareil.arret, null);
    assert.deepEqual(
      Object.fromEntries(appareil.messages('j').map((m) => [m.de, m.texte.split(',')])),
      Object.fromEntries(
        ['radio', 'panneau', 'programme', 'lien'].map((partie) => [partie, INTERFACE[partie]]),
      ),
    );
  } finally {
    appareil.fermer();
    radio.fermer();
    carte.fermer();
  }
});

test('the controls are those of interface.json', () => {
  assert.throws(
    () => lirePanneau([{ type: '?', id: 'a' }]),
    ({ message }) => {
      const connus = message.split(' : ')[1].replace(' sont possibles', '').split(', ');
      assert.deepEqual(connus.sort(), INTERFACE.controles);
      return true;
    },
  );
});

// Its frames are those of the library: valeurs.essai.mjs asks it for them.
test('the values are announced as interface.json says', async () => {
  const code = `export default { interface: ${INTERFACE.version}, nom: 'Contrat', demarrer({ panneau, radio }) {
    panneau.decrire([{ type: 'champ', id: 'c', nom: 'C', bouton: 'B', action(texte) {
      radio.annoncerValeur(...JSON.parse(texte));
    } }]);
  } };`;
  const radio = creerPair({ canal: new BroadcastChannel('contrat-valeurs') });
  let annonce = null;
  const { agir } = radio;
  radio.agir = (fn) =>
    agir((ble) => {
      const resultat = fn(ble);
      annonce = ble.annonce && Buffer.from(ble.annonce.adv).toString('hex');
      return resultat;
    });
  const appareil = creerAppareil({ radio, adresseCarte: 'x', code, ouvrirPiece });
  const attendre = async (condition) => {
    for (let i = 0; i < 500 && !condition(); i++) await new Promise((r) => setTimeout(r, 10));
  };
  try {
    await attendre(() => appareil.controles.length === 1);
    for (const { nom, valeur, octets } of INTERFACE.valeurs) {
      appareil.agir('c', JSON.stringify([nom, valeur]), { envoyer: true });
      await attendre(() => annonce === octets);
      assert.equal(annonce, octets, `${nom} ${valeur}`);
    }
  } finally {
    appareil.fermer();
    radio.fermer();
  }
});
