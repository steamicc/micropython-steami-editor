// The Bluetooth connections between simulated boards: two engines on the same air, as two
// tabs of a browser, behind the real aioble, then with the functions of bluetooth.BLE alone.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { after } from 'node:test';
import { hexDe } from './air.mjs';
import { arreterTout, lancer, lancerDansWorker, nouvelAir } from './banc.mjs';

after(arreterTout);

const pause = (ms) => new Promise((resoudre) => setTimeout(resoudre, ms));

// Runs programs on one air: jouer({ serveur: code, client: code }, async (bancs, lancer) =>
// ...). lancer(nom, code): one more board, later.
async function jouer(programmes, fn) {
  const air = nouvelAir();
  const bancs = {};
  const ajouter = async (nom, code) => (bancs[nom] = await lancerDansWorker(code, { air }));
  try {
    for (const [nom, code] of Object.entries(programmes)) await ajouter(nom, code);
    await fn(bancs, ajouter);
  } finally {
    await Promise.all(Object.values(bancs).map((banc) => banc.arreter()));
  }
}

// Waits for a text of the console, and says what it holds when it does not come.
async function voir(banc, texte, delai = 15000) {
  const limite = Date.now() + delai;
  while (!banc.texte.includes(texte)) {
    assert.ok(Date.now() < limite, `${JSON.stringify(texte)} not in:\n${banc.texte}`);
    await pause(20);
  }
}

// What both programs of aioble start with. trouver(nom): the board of this name.
const DEBUT = `import asyncio
import aioble
import bluetooth
SERVICE = bluetooth.UUID(0x181A)
VALEUR = bluetooth.UUID(0x2A6E)
TEXTE = bluetooth.UUID('12345678-1234-5678-1234-56789abcdef0')
async def trouver(nom):
    while True:
        async with aioble.scan(2000, 30000, 30000, True) as scanner:
            async for resultat in scanner:
                if resultat.name() == nom:
                    return resultat.device
`;

const SERVEUR = `${DEBUT}
service = aioble.Service(SERVICE)
valeur = aioble.Characteristic(service, VALEUR, read=True, notify=True, indicate=True)
texte = aioble.Characteristic(service, TEXTE, write=True, capture=True)
aioble.register_services(service)
valeur.write(b'debut')
async def principal():
    print('pret')
    while True:
        connexion = await aioble.advertise(50000, name='Serveur', services=[SERVICE])
        print('connecte', connexion.device.addr_hex())
        while connexion.is_connected():
            try:
                with connexion.timeout(None):
                    _, recu = await texte.written()
            except aioble.DeviceDisconnectedError:
                break
            print('ecrit', recu)
            if recu == b'notifier':
                valeur.write(b'abonne', send_update=True)
            elif recu == b'direct':
                valeur.notify(connexion, b'direct')
            elif recu == b'indiquer':
                await valeur.indicate(connexion, b'indication')
                print('confirmee')
            elif recu == b'fin':
                await connexion.disconnect()
        print('deconnecte')
asyncio.run(principal())
`;

const client = (corps) => `${DEBUT}
async def principal():
    appareil = await trouver('Serveur')
    connexion = await appareil.connect(timeout_ms=5000)
    print('connecte', connexion.device.addr_hex())
    service = await connexion.service(SERVICE)
    valeur = await service.characteristic(VALEUR)
    texte = await service.characteristic(TEXTE)
${corps.replace(/^(?=.)/gm, '    ')}
asyncio.run(principal())
`;

test('aioble: connect, read, write, notify, indicate, and the client disconnects', async () => {
  const programme = client(`print('lu', await valeur.read())
await texte.write(b'bonjour')
await valeur.subscribe(notify=True)
await texte.write(b'notifier')
print('notifie', await valeur.notified(timeout_ms=5000))
await texte.write(b'direct')
print('notifie', await valeur.notified(timeout_ms=5000))
await valeur.subscribe(notify=False, indicate=True)
await texte.write(b'indiquer')
print('indique', await valeur.indicated(timeout_ms=5000))
try:
    await texte.read()
except ValueError as e:
    print(e)
print('mtu', await connexion.exchange_mtu())
await connexion.disconnect()
print('fini', connexion.is_connected())
`);
  await jouer({ serveur: SERVEUR, client: programme }, async ({ serveur, client: c }) => {
    await voir(c, 'fini False');
    await voir(serveur, 'deconnecte');
    const adresses = [serveur, c].map(({ page }) => hexDe(page.adresse));
    assert.equal(
      c.texte.replace(/^\[STeaMi\].*\n/m, ''),
      `connecte ${adresses[0]}
lu b'debut'
notifie b'abonne'
notifie b'direct'
indique b'indication'
Unsupported
mtu 256
fini False
`,
    );
    assert.equal(
      serveur.texte.replace(/^\[STeaMi\].*\n/m, ''),
      `pret
connecte ${adresses[1]}
ecrit b'bonjour'
ecrit b'notifier'
ecrit b'direct'
ecrit b'indiquer'
confirmee
deconnecte
`,
    );
  });
});

test('aioble: the server disconnects, the client hears it and connects again', async () => {
  const programme = client(`await texte.write(b'fin')
await connexion.disconnected(timeout_ms=5000)
print('parti', connexion.is_connected())
appareil = await trouver('Serveur')
connexion = await appareil.connect(timeout_ms=5000)
print('encore', connexion.is_connected())
await asyncio.sleep(60)
`);
  await jouer({ serveur: SERVEUR, client: programme }, async ({ serveur, client: c }) => {
    await voir(c, 'encore True');
    assert.ok(c.texte.includes('parti False'), c.texte);
    assert.equal(serveur.texte.match(/connecte \w\w:/g).length, 2, serveur.texte);
    // The panel of each board: the other one, connected.
    for (const banc of [serveur, c]) {
      assert.deepEqual(
        banc.air.voisins.map((v) => v.connectee),
        [true],
      );
    }
  });
});

test('aioble: a board that stops is disconnected for the other one, either way', async () => {
  const attendre = client(`print('attend')
try:
    with connexion.timeout(20000):
        await valeur.notified()
except aioble.DeviceDisconnectedError:
    print('perdu')
`);
  await jouer({ serveur: SERVEUR, client: attendre }, async ({ serveur, client: c }) => {
    await voir(c, 'attend');
    await serveur.arreter();
    await voir(c, 'perdu');
    assert.deepEqual(c.air.voisins, []);
  });
  // The program of the client ends while it is connected.
  await jouer({ serveur: SERVEUR, client: client('pass\n') }, async ({ serveur, client: c }) => {
    await c.attendreFin();
    await voir(serveur, 'deconnecte');
    assert.deepEqual(serveur.air.voisins, []);
  });
});

test('aioble: a board that no longer advertises: the connect times out', async () => {
  const balise = `${DEBUT}
async def principal():
    try:
        await aioble.advertise(50000, name='Serveur', timeout_ms=1500)
    except asyncio.TimeoutError:
        print('muet')
    await asyncio.sleep(60)
asyncio.run(principal())
`;
  const tardif = `${DEBUT}
async def principal():
    appareil = await trouver('Serveur')
    await asyncio.sleep(2)
    try:
        await appareil.connect(timeout_ms=1000)
    except asyncio.TimeoutError:
        print('trop tard')
asyncio.run(principal())
`;
  await jouer({ balise, tardif }, async (bancs) => {
    await voir(bancs.tardif, 'trop tard');
    assert.ok(bancs.balise.texte.includes('muet'), bancs.balise.texte);
  });
});

test('a fast sender: no update is lost without an error, and they keep their order', async () => {
  // It never waits: the calls of the radio look at the board.
  const emetteur = `import bluetooth
from time import sleep_ms
ble = bluetooth.BLE()
ble.active(True)
conn = None
def irq(evenement, donnees):
    global conn
    if evenement == 1:
        conn = donnees[0]
ble.irq(irq)
((h,),) = ble.gatts_register_services(((bluetooth.UUID(0x181A), ((bluetooth.UUID(0x2A6E), 0x10),)),))
ble.gap_advertise(50000, b'\\x02\\x01\\x06')
while conn is None:
    sleep_ms(10)
n = refus = 0
while n < 300:
    try:
        ble.gatts_notify(conn, h, n.to_bytes(2, 'little'))
        n += 1
    except OSError as e:
        assert e.errno == 12
        refus += 1
print('envoyes', n, refus > 0)
sleep_ms(60000)
`;
  const recepteur = `import bluetooth
from time import sleep_ms
ble = bluetooth.BLE()
ble.active(True)
recus = []
cible = None
def irq(evenement, donnees):
    global cible
    if evenement == 5 and cible is None:
        cible = donnees[0], bytes(donnees[1])
    elif evenement == 18:
        recus.append(int.from_bytes(bytes(donnees[2]), 'little'))
ble.irq(irq)
ble.gap_scan(0, 30000, 30000)
while cible is None:
    sleep_ms(10)
ble.gap_connect(*cible)
while len(recus) < 300:
    # It computes: the messages wait.
    for _ in range(20000):
        pass
    sleep_ms(1)
print('ordre', recus == list(range(300)))
sleep_ms(60000)
`;
  await jouer({ emetteur, recepteur }, async (bancs) => {
    await voir(bancs.recepteur, 'ordre True', 40000);
    await voir(bancs.emetteur, 'envoyes 300 True');
  });
});

const exemple = (id) =>
  JSON.parse(readFileSync(new URL(`../../public/exemples/${id}.json`, import.meta.url))).fichiers;

// A central with the functions of bluetooth.BLE alone, for the UART of
// communication/ble-telephone: what a phone does.
const TELEPHONE = `import bluetooth
from time import sleep_ms
ble = bluetooth.BLE()
ble.active(True)
vus = []
fait = {}
def irq(evenement, donnees):
    if evenement == 5:
        if b'WB55-UART' in bytes(donnees[4]):
            fait['adresse'] = donnees[0], bytes(donnees[1])
    elif evenement in (9, 11, 13):
        vus.append((evenement,) + donnees[1:-1] + (str(donnees[-1]),))
    elif evenement == 18:
        fait['recu'] = donnees[1], bytes(donnees[2])
    elif evenement != 6:
        fait[evenement] = tuple(bytes(d) if isinstance(d, memoryview) else d for d in donnees)
ble.irq(irq)
def attendre(quoi):
    while quoi not in fait:
        sleep_ms(5)
    return fait.pop(quoi)
ble.gap_scan(0, 30000, 30000, True)
ble_adresse = attendre('adresse')
ble.gap_connect(*ble_adresse)
conn, type_adresse, adresse = attendre(7)
print((type_adresse, adresse) == ble_adresse)
ble.gattc_discover_services(conn, bluetooth.UUID('6E400001-B5A3-F393-E0A9-E50E24DCCA9E'))
print(attendre(10)[1], vus[0][0])
_, debut, fin, _ = vus.pop()
ble.gattc_discover_characteristics(conn, debut, fin)
print(attendre(12)[1], len(vus))
tx, rx = vus[0][2], vus[1][2]
print(tx - debut, rx - debut, vus[0][3], vus[1][3])
ble.gattc_write(conn, rx, 'salut', 1)
print(attendre(17)[1:] == (rx, 0))
print('temperature', attendre('recu') == (tx, b'21.5\\n'))
print(ble.gap_disconnect(conn))
print(attendre(8)[0] == conn, ble.gap_disconnect(conn))
`;

test('the low level, with the UART of ble-telephone', async () => {
  const serveur = exemple('communication/ble-telephone').map((f) =>
    f.nom === 'main.py'
      ? {
          ...f,
          contenu: `${f.contenu.trimEnd()}\n    if uart.any():\n        print('recu', bytes(uart.read()))\n`,
        }
      : f,
  );
  await jouer({ serveur, telephone: TELEPHONE }, async ({ serveur: s, telephone }, ajouter) => {
    const attendu = 'True\n0 9\n0 2\n2 5 16 8\nTrue\ntemperature True\nTrue\nTrue False\n';
    await telephone.attendreFin();
    assert.equal(telephone.texte, attendu);
    await voir(s, "recu b'salut'");
    assert.ok(!s.texte.includes('Traceback'), s.texte);
    // It advertises again, for the next phone.
    const autre = await ajouter('autre', TELEPHONE);
    await autre.attendreFin();
    assert.equal(autre.texte, attendu);
  });
});

test('the examples that wait for a phone advertise, without an error', async () => {
  await jouer(
    {
      temperature: exemple('communication/ble-temperature'),
      uart: exemple('communication/ble-telephone'),
      voisins: exemple('communication/ble-voisins'),
    },
    async ({ temperature, uart, voisins }) => {
      await voir(temperature, 'Température : 21.5 °C');
      await voir(uart, 'Adresse MAC : ');
      await voir(voisins, 'appareils trouvés');
      for (const nom of ['STeaMi-temp', 'WB55-UART']) {
        assert.ok(voisins.texte.includes(nom), voisins.texte);
      }
      assert.ok(!`${temperature.texte}${uart.texte}`.includes('Traceback'));
    },
  );
});

test('the errors and the values of bluetooth.BLE, as the firmware', async () => {
  const { fin, texte } = await lancer(`import bluetooth
from bluetooth import UUID
ble = bluetooth.BLE()
def essayer(fn, *args, **kwargs):
    try:
        print(fn(*args, **kwargs))
    except Exception as e:
        print(type(e).__name__, e.errno if isinstance(e, OSError) else e)
essayer(ble.config, 'mtu')
essayer(ble.gap_connect, 1, b'123456')
essayer(ble.gatts_register_services, ())
essayer(ble.gattc_read, 0, 3)
essayer(ble.gatts_read, 3)
ble.active(True)
essayer(ble.config, 'mtu')
essayer(ble.config, mtu=10)
essayer(ble.config, 'rxbuf')
essayer(ble.gap_connect, 1)
essayer(ble.gap_connect, 1, b'12345')
essayer(ble.gap_connect, None)
essayer(ble.gap_disconnect, 1)
essayer(ble.gattc_discover_services, 1, 0x181A)
essayer(ble.gattc_discover_services, 1, UUID(0x181A))
essayer(ble.gatts_register_services, ((0x181A, ()),))
essayer(ble.gatts_register_services, ((UUID(0x181A), ((UUID(1),),)),))
h = ble.gatts_register_services(
    ((UUID(0x181A), ((UUID(0x2A6E), 0x12, ((UUID(0x2901), 2),)), (UUID(0x2A6F), 8))), (UUID(0x180F), ())))
print(h)
essayer(ble.gatts_write, h[0][0], b'x' * 30)
essayer(ble.gatts_write, 999, b'')
print(len(ble.gatts_read(h[0][0])), ble.gatts_read(999))
essayer(ble.gatts_notify, 1, h[0][0])
essayer(ble.gatts_set_buffer, 999, 10)
ble.gap_advertise(100000, b'')
essayer(ble.gatts_register_services, ())
`);
  assert.equal(fin, 'normale', texte);
  assert.equal(
    texte,
    `OSError 19
OSError 19
OSError 19
OSError 19
b''
256
OSError 22
ValueError unknown config param
TypeError invalid addr
ValueError invalid addr
OSError 114
False
TypeError UUID
OSError 107
ValueError invalid service UUID
ValueError invalid characteristic tuple
((21, 23, 25), ())
30
OSError 22
30 b''
OSError 107
OSError 22
OSError 16
`,
  );
});

test('a handler that raises: its error is printed, it is not called again', async () => {
  const { fin, texte } = await lancer(`import bluetooth
from time import sleep_ms
ble = bluetooth.BLE()
ble.active(True)
def irq(evenement, donnees):
    1 / 0
ble.irq(irq)
for _ in range(2):
    ble.gap_scan(20)
    sleep_ms(100)
print('fini')
`);
  assert.equal(fin, 'normale', texte);
  assert.equal(
    texte,
    `Unhandled exception in IRQ callback handler
Traceback (most recent call last):
  File "main.py", line 6, in irq
ZeroDivisionError: divide by zero
fini
`,
  );
});
