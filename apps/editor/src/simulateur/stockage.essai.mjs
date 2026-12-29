// What the DAPLink chip of the simulated board keeps, behind the real drivers: the file of
// the USB drive (UsbFile, daplink_flash) and the config zone (Steami.config()), from one
// program to the next.
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { arreterTout, lancer } from './banc.mjs';
import { creerMemoire } from './memoire.mjs';

after(arreterTout);

const sansBanniere = (texte) => texte.replace(/^\[STeaMi\].*\n/gm, '');

test('the board finds its release in the config zone, as a prepared V1c', async () => {
  const { texte } = await lancer(`
from steami import Steami
Steami.begin()
print(Steami.release_name(), Steami.origin(), Steami.revision())
print(Steami.daplink_bridge().firmware_release_name())
`);
  assert.equal(
    texte,
    '[STeaMi] Board V1c (read from the board config, revision 131)\nV1c config 131\n2026-11-29.5\n',
  );
});

test('UsbFile: a name, lines, then the file is kept for the next program', async () => {
  const page = creerMemoire();
  const premier = await lancer(
    `
from steami import UsbFile
f = UsbFile()
print(f.is_empty(), f.set_name('mesures', 'csv'), f.write_line('t;v'), f.write_line('1;2'))
print(f.is_empty())
`,
    { page },
  );
  assert.equal(sansBanniere(premier.texte), 'True True True True\nFalse\n');
  assert.deepEqual(page.stockage.lire(), {
    nom: 'MESURES.CSV',
    taille: 8,
    config: '{"rev":131}',
  });
  const second = await lancer(
    `
from steami import Steami
flash = Steami.daplink_flash()
print(flash.get_filename(), flash.read())
`,
    { page },
  );
  assert.equal(sansBanniere(second.texte), "('MESURES', 'CSV') b't;v\\n1;2\\n'\n");
});

test('clear() waits for the erase, then the file is empty', async () => {
  const page = creerMemoire();
  const { texte } = await lancer(
    `
from time import ticks_diff, ticks_ms
from steami import UsbFile
f = UsbFile()
f.write_line('x')
debut = ticks_ms()
print(f.clear(), f.is_empty(), ticks_diff(ticks_ms(), debut) >= 400)
`,
    { page },
  );
  assert.equal(sansBanniere(texte), 'True True True\n');
  assert.equal(page.stockage.lire().taille, 0);
});

test('a bad name is refused by the chip, as on the board', async () => {
  // The later releases of the library raise OSError here, once they have read the error.
  const { texte, page } = await lancer(`
from daplink_bridge import DaplinkBridge
from daplink_flash import DaplinkFlash
from machine import I2C
pont = DaplinkBridge(I2C(1))
try:
    DaplinkFlash(pont).set_filename('A.B', 'CSV')
    pont._wait_busy()
    print(hex(pont.read_error()))
except OSError as erreur:
    print('0x2' if '0x02' in str(erreur) else erreur)
`);
  assert.equal(texte, '0x2\n');
  assert.equal(page.stockage.lire().nom, null);
});

test('Steami.config(): saved, then read back by the next program', async () => {
  const page = creerMemoire();
  await lancer(
    `
from steami import Steami
c = Steami.config()
c.board_name = 'STeaMi-07'
c.save()
`,
    { page },
  );
  assert.equal(page.stockage.lire().config, '{"rev":131,"name":"STeaMi-07"}');
  const { texte } = await lancer('from steami import Steami\nprint(Steami.config().board_name)\n', {
    page,
  });
  assert.equal(sansBanniere(texte), 'STeaMi-07\n');
});
