// The radio between simulated boards, behind the real steami.Radio and the real aioble: two
// engines on the same air, as two tabs of a browser.
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { hexDe } from './air.mjs';
import { arreterTout, lancer, lancerDansWorker, nouvelAir } from './banc.mjs';

after(arreterTout);

const pause = (ms) => new Promise((resoudre) => setTimeout(resoudre, ms));

// Waits until condition(): false after delai ms.
async function attendreQue(condition, delai = 10000) {
  const limite = Date.now() + delai;
  while (Date.now() < limite) {
    if (condition()) return true;
    await pause(20);
  }
  return false;
}

const RECEPTEUR = `from time import sleep_ms
from steami import Radio
radio = Radio()
radio.set_group(4)
radio.receive()
print('pret')
while True:
    recu = radio.receive()
    if recu:
        print('recu', recu)
    sleep_ms(50)
`;

const EMETTEUR = `from time import sleep_ms
from steami import Radio
radio = Radio()
radio.set_group(4)
print('nom', radio.name())
sleep_ms(500)
radio.send('Bonjour !')
radio.send_value('temperature', 21)
print('envoye')
`;

test('a message of steami.Radio goes from one board to another', async () => {
  const air = nouvelAir();
  const recepteur = await lancerDansWorker(RECEPTEUR, { air });
  const emetteur = await lancerDansWorker(EMETTEUR, { air });
  try {
    await recepteur.attendreTexte('pret\n');
    await emetteur.attendreTexte('envoye\n');
    const nom = /nom STeaMi-(\w{4})/.exec(emetteur.texte)[1];
    assert.ok(
      await attendreQue(() => recepteur.texte.includes(`recu (1, 'temperature', 21, '${nom}')`)),
      recepteur.texte,
    );
    assert.ok(recepteur.texte.includes(`recu (0, None, 'Bonjour !', '${nom}')`), recepteur.texte);
    // Each message once.
    assert.equal(recepteur.texte.match(/recu/g).length, 2, recepteur.texte);
  } finally {
    await recepteur.arreter();
    await emetteur.arreter();
  }
});

test('alone, the radio sends and receives nothing, without an error', async () => {
  const { fin, texte } = await lancer(`from steami import Radio
radio = Radio()
radio.send('Bonjour !')
print(radio.receive(), radio.scan(300), radio.devices())
`);
  assert.equal(fin, 'normale', texte);
  assert.equal(texte, 'None 0 []\n');
});

const BALISE = `import asyncio
import aioble
async def principal():
    print('pret')
    while True:
        await aioble.advertise(50000, name='Balise', connectable=False, timeout_ms=None)
asyncio.run(principal())
`;

const SCANNER = `import asyncio
import aioble
async def principal():
    while True:
        async with aioble.scan(500, 30000, 30000, True) as scanner:
            async for resultat in scanner:
                if resultat.name() == 'Balise':
                    print('vu', resultat.rssi, resultat.device.addr_hex())
asyncio.run(principal())
`;

test('aioble: a scan sees the other board, with the RSSI of its distance', async () => {
  const air = nouvelAir();
  const balise = await lancerDansWorker(BALISE, { air });
  const scanner = await lancerDansWorker(SCANNER, { air });
  try {
    await balise.attendreTexte('pret\n');
    const adresse = hexDe(balise.page.adresse);
    assert.ok(await attendreQue(() => scanner.texte.includes(`vu -75 ${adresse}`)), scanner.texte);
    // The pupil moves the beacon to 10 cm: the same distance on both boards.
    scanner.air.regler(adresse, 0.1);
    assert.ok(await attendreQue(() => scanner.texte.includes(`vu -35 ${adresse}`)), scanner.texte);
    assert.ok(
      await attendreQue(() => balise.air.voisins.length === 0 && scanner.air.voisins.length === 1),
    );
    assert.deepEqual(scanner.air.voisins, [
      { adresse, nom: 'Balise', distance: 0.1, connectee: false },
    ]);
    // The beacon stops: it leaves the list.
    await balise.arreter();
    assert.ok(await attendreQue(() => scanner.air.voisins.length === 0));
  } finally {
    await balise.arreter();
    await scanner.arreter();
  }
});

test('the stack refuses to scan while it advertises, as the WB55', async () => {
  const { fin, texte } = await lancer(`import bluetooth
ble = bluetooth.BLE()
ble.active(True)
ble.gap_advertise(100000, b'\\x02\\x01\\x06', connectable=False)
try:
    ble.gap_scan(100, 30000, 30000)
except OSError as e:
    print(e.errno)
ble.gap_advertise(None)
ble.gap_scan(100, 30000, 30000)
try:
    ble.gap_advertise(100000)
except OSError as e:
    print(e.errno)
`);
  assert.equal(fin, 'normale', texte);
  assert.equal(texte, '-642\n-524\n');
});
