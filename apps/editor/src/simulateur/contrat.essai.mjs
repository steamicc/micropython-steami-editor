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
