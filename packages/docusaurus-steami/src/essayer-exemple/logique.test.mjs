// Tests de la logique propre au wiki du composant EssayerExemple (le reste est testé dans le
// paquet @steamicc/board-connection).
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  estEnBas,
  idValide,
  nomFichier,
  sourceValide,
  telechargerExemple,
  urlBin,
} from './logique.mjs';

test('urlBin et nomFichier', () => {
  assert.equal(
    urlBin('VL53L1X/GestureDetection'),
    '/exemples-arduino/VL53L1X/GestureDetection.bin',
  );
  assert.equal(nomFichier('VL53L1X/GestureDetection'), 'GestureDetection.bin');
  assert.equal(urlBin('APDS9960/ambient_light'), '/exemples-arduino/APDS9960/ambient_light.bin');
  assert.equal(nomFichier('APDS9960/ambient_light'), 'ambient_light.bin');
});

test('urlBin : source du dépôt arduino-steami-sample', () => {
  assert.equal(
    urlBin('CAPTEURS/Distance', 'sample'),
    '/exemples-arduino-sample/CAPTEURS/Distance.bin',
  );
  assert.equal(
    urlBin('APDS9960/ambient_light', 'sample'),
    '/exemples-arduino-sample/APDS9960/ambient_light.bin',
  );
  assert.equal(nomFichier('CAPTEURS/Distance'), 'Distance.bin');
});

test('nomFichier : croquis du sample nommé page-exemple.bin', () => {
  assert.equal(nomFichier('boussole/cap', 'sample'), 'boussole-cap.bin');
  assert.equal(nomFichier('ecran/jauge', 'sample'), 'ecran-jauge.bin');
  assert.equal(nomFichier('VL53L1X/GestureDetection', 'bibliotheque'), 'GestureDetection.bin');
});

test('urlBin : source par défaut et source explicite identiques', () => {
  assert.equal(urlBin('BLE/BleBeacon'), urlBin('BLE/BleBeacon', 'bibliotheque'));
  assert.equal(urlBin('BLE/BleBeacon', undefined), '/exemples-arduino/BLE/BleBeacon.bin');
});

test('urlBin : source inconnue refusée', () => {
  assert.equal(urlBin('CAPTEURS/Distance', 'autre'), null);
  assert.equal(urlBin('CAPTEURS/Distance', ''), null);
  assert.equal(urlBin('CAPTEURS/Distance', null), null);
  assert.equal(sourceValide('sample'), true);
  assert.equal(sourceValide('bibliotheque'), true);
  assert.equal(sourceValide('autre'), false);
  assert.equal(sourceValide('toString'), false);
});

test('idValide', () => {
  assert.equal(idValide('VL53L1X/GestureDetection'), true);
  assert.equal(idValide('APDS9960/ambient_light'), true);
  assert.equal(idValide('../x'), false);
  assert.equal(idValide('VL53L1X'), false);
  assert.equal(idValide('a/b/c'), false);
});

test('idValide : source sample, seulement le format page/exemple', () => {
  assert.equal(idValide('ecran/jauge', 'sample'), true);
  assert.equal(idValide('premier-essai/led-rouge', 'sample'), true);
  assert.equal(idValide('ECRAN/EcranJauge', 'sample'), false);
  assert.equal(idValide('PREMIERS/ClignoterLed', 'sample'), false);
  assert.equal(idValide('ECRAN/EcranJauge', 'bibliotheque'), true);
  assert.equal(idValide('ecran/jauge'), false);
  assert.equal(idValide('ecran/jauge', 'bibliotheque'), false);
  assert.equal(idValide('VL53L1X/GestureDetection'), true);
  assert.equal(idValide('ecran/Jauge', 'sample'), false);
  assert.equal(idValide('ecran/jauge_2', 'sample'), false);
  assert.equal(idValide('../x', 'sample'), false);
  assert.equal(idValide(42, 'sample'), false);
});

test('telechargerExemple : renvoie le .bin, revalidé auprès du serveur', async () => {
  const appels = [];
  const contenu = new ArrayBuffer(4);
  const recuperer = async (href, options) => {
    appels.push([href, options]);
    return { ok: true, arrayBuffer: async () => contenu };
  };
  assert.equal(await telechargerExemple('/exemples-arduino/A/B.bin', recuperer), contenu);
  assert.deepEqual(appels, [['/exemples-arduino/A/B.bin', { cache: 'no-cache' }]]);
});

test('telechargerExemple : réseau coupé, message en français qui dit quoi faire', async () => {
  const coupe = async () => {
    throw new TypeError('Failed to fetch');
  };
  await assert.rejects(telechargerExemple('/x.bin', coupe), {
    name: 'ErreurLecteur',
    message:
      "Impossible de télécharger l'exemple : vérifier la connexion à Internet, puis réessayer.",
  });
  const coupeEnCours = async () => ({
    ok: true,
    arrayBuffer: async () => {
      throw new TypeError('network error');
    },
  });
  await assert.rejects(telechargerExemple('/x.bin', coupeEnCours), /vérifier la connexion/);
});

test('telechargerExemple : fichier absent', async () => {
  const absent = async () => ({ ok: false, status: 404 });
  await assert.rejects(telechargerExemple('/x.bin', absent), {
    name: 'ErreurLecteur',
    message: /^Exemple introuvable sur le site \(erreur 404\) : recharger la page/,
  });
});

test('estEnBas : la console suit seulement si le lecteur est en bas', () => {
  // 100 px visibles sur 500 : en bas quand scrollTop vaut 400, à 4 px près.
  assert.equal(estEnBas({ scrollTop: 400, clientHeight: 100, scrollHeight: 500 }), true);
  assert.equal(estEnBas({ scrollTop: 396, clientHeight: 100, scrollHeight: 500 }), true);
  assert.equal(estEnBas({ scrollTop: 395, clientHeight: 100, scrollHeight: 500 }), false);
  assert.equal(estEnBas({ scrollTop: 0, clientHeight: 100, scrollHeight: 500 }), false);
  // Contenu plus court que la zone visible : toujours en bas.
  assert.equal(estEnBas({ scrollTop: 0, clientHeight: 100, scrollHeight: 60 }), true);
});
