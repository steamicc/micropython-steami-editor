// The phone (an extension, public/extensions/telephone.mjs) with the real engine: the text in
// both ways, which no example of the catalogue does. The two examples that wait for a phone
// have their scenarios (scenarios/communication.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { after } from 'node:test';
import { hexDe } from './air.mjs';
import { arreterTout, lancerDansWorker, nouvelAir } from './banc.mjs';
import { trouver } from './extensions/appareil.mjs';
import { fermerPieces, poserAppareil } from './extensions/piece.banc.mjs';

after(arreterTout);
after(fermerPieces);

async function attendreQue(condition, message, delai = 20_000) {
  const limite = Date.now() + delai;
  while (!condition()) {
    if (Date.now() > limite) assert.fail(message());
    await new Promise((r) => setTimeout(r, 20));
  }
}

const { fichiers: EXEMPLE } = JSON.parse(
  readFileSync(
    new URL('../../public/exemples/communication/ble-telephone.json', import.meta.url),
    'utf8',
  ),
);
// The example, that answers what it receives, then stops.
const ECHO = EXEMPLE.map((f) =>
  f.nom === 'main.py'
    ? {
        ...f,
        contenu: `import utime
import bluetooth
from stm32_ble_uart import UART_BLE
uart = UART_BLE(bluetooth.BLE())
texte = ''
while texte != 'fin':
    if uart.any():
        texte = uart.read().decode()
        print('recu', texte)
        uart.write('echo ' + texte + '\\n')
    utime.sleep_ms(20)
`,
      }
    : f,
);

test('the UART of ble-telephone: texts both ways, then the program ends', async () => {
  const air = nouvelAir();
  const carte = await lancerDansWorker(ECHO, { air });
  const { appareil, fermer } = await poserAppareil('telephone', {
    ...{ air, adresseCarte: hexDe(carte.page.adresse), fichiers: ECHO },
  });
  const voir = (id) => trouver(appareil.controles, id);
  const recus = () => appareil.messages('textes').map((m) => m.texte);
  const etat = () => JSON.stringify([appareil.arret, voir('etat'), recus(), carte.texte]);
  try {
    appareil.agir('chercher', null);
    await attendreQue(() => voir('connecter').visible, etat);
    assert.deepEqual(
      voir('appareils').liste.map((o) => o.nom),
      ['WB55-UART'],
    );
    appareil.agir('connecter', null);
    await attendreQue(() => voir('envoi').visible, etat);
    appareil.agir('envoi', 'Été 21 °C', { envoyer: true });
    await attendreQue(() => recus().includes('echo Été 21 °C'), etat);
    assert.ok(carte.texte.includes('recu Été 21 °C\n'), carte.texte);
    appareil.agir('envoi', 'fin', { envoyer: true });
    await attendreQue(() => voir('etat').texte.startsWith('La carte est partie'), etat);
    assert.ok(voir('connecter').visible);
    assert.equal(appareil.arret, null);
  } finally {
    fermer();
    await carte.arreter();
  }
});
