// The commands sent to the board, run by a real MicroPython (the engine of the simulator)
// on a bus and a bridge written here.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ouvrirCarteReelle } from '../carte/replReel.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { avecRevision, configurerRevision, decisionRevision, lireZone } from './revision.mjs';

const octets = (texte) => new TextEncoder().encode(texte);
const texte = (o) => new TextDecoder().decode(o);

// puces: { address: { register: value } }; zone: the text it holds, null for none. The
// first rates writings stop after 4 bytes.
async function ouvrir({ puces = { 0x76: { 0xd0: 0x60 } }, zone = '', rates = 0 } = {}) {
  const carte = await ouvrirCarteReelle({
    fichiers: {
      '/lib/essai_puces.py': `PUCES = {${Object.entries(puces).map(
        ([a, r]) => `${a}: {${Object.entries(r).map(([k, v]) => `${k}: ${v}`)}}`,
      )}}\n`,
      '/lib/daplink_bridge.py': `import os
class DaplinkBridge:
    def __init__(self, i2c):
        pass
    def has_config_zone(self):
        return ${zone === null ? 'False' : 'True'}
    def read_config(self):
        with open('/flash/zone', 'rb') as f:
            return f.read()
    def clear_config(self):
        with open('/flash/zone', 'wb') as f:
            f.write(b'')
    def write_config(self, octets):
        with open('/flash/rates') as f:
            rates = int(f.read())
        with open('/flash/rates', 'w') as f:
            f.write(str(max(0, rates - 1)))
        with open('/flash/zone', 'wb') as f:
            f.write(octets[:4] if rates else octets)
`,
      zone: zone ?? '',
      rates: String(rates),
    },
  });
  return { repl: carte.brancher(), zone: () => texte(carte.contenu().zone) };
}

const MACHINE = `import sys
if '/lib' not in sys.path: sys.path.append('/lib')
class I2C:
    def __init__(self, nom):
        assert nom == 'I2CINT'
    def readfrom_mem(self, a, r, n):
        from essai_puces import PUCES
        try:
            return bytes([PUCES[a][r]])
        except KeyError:
            raise OSError(19)
class Machine: pass
Machine.I2C = I2C
sys.modules['machine'] = Machine
`;

// The engine has no machine.I2C, and cannot be stopped.
async function preparer(options) {
  const c = await ouvrir(options);
  await c.repl.executer(MACHINE);
  return { ...c, repl: { ...c.repl, arreter: async () => true } };
}

test('the sensors and the zone are read on the board', async () => {
  const c = await preparer({ zone: '{"name":"Éa"}' });
  const lue = await lireZone(c.repl);
  assert.equal(lue.capteurs, 'V1c');
  assert.equal(texte(lue.zone), '{"name":"Éa"}');
  const b = await preparer({ puces: { 0x5f: { 0x0f: 0xbc } } });
  assert.deepEqual(await lireZone(b.repl), { capteurs: 'V1ab', zone: new Uint8Array() });
  const muette = await preparer({ puces: {}, zone: null });
  assert.deepEqual(await lireZone(muette.repl), { capteurs: null, zone: null });
});

const hexa = (t) => Buffer.from(t).toString('hex');
// The copies of one board; refus: nothing can be kept.
function faireCopies(copie = null, { refus = false } = {}) {
  const copies = {
    copie: copie === null ? null : hexa(copie),
    gardees: [],
    lire: () => copies.copie,
    garder(zone) {
      copies.gardees.push(zone && Buffer.from(zone, 'hex').toString());
      if (!refus || zone === null) copies.copie = zone;
      return copies.copie === zone;
    },
  };
  return copies;
}
const configurer = (c, copies, options) =>
  configurerRevision(c.repl, { copies, surEcriture() {}, ...options });

test('the code is written and read back, a first writing that fails is done again', async () => {
  for (const rates of [0, 1]) {
    const c = await preparer({ zone: '{"tc":{"bme":{"g":1.0,"o":-0.50}}}', rates });
    const copies = faireCopies();
    const r = await configurer(c, copies);
    assert.deepEqual(r, {
      avant: 'aucune',
      apres: '131',
      ecrite: true,
      note: null,
      echec: false,
      abandon: false,
    });
    assert.equal(c.zone(), '{"rev":131,"tc":{"bme":{"g":1.0,"o":-0.50}}}');
    assert.deepEqual(copies.gardees, ['{"tc":{"bme":{"g":1.0,"o":-0.50}}}', null]);
  }
});

test('a new zone cut at its first writing is known as such', async () => {
  const c = await preparer({ rates: 2 });
  const copies = faireCopies();
  assert.equal((await configurer(c, copies)).echec, true);
  assert.equal(c.zone(), '{"re');
  assert.equal((await configurer(c, copies)).ecrite, true);
  assert.equal(c.zone(), '{"rev":131}');
  assert.equal(copies.copie, null);
});

test('a copy is put back whatever the sensors say, also next to a code written elsewhere', async () => {
  for (const [options, zone, note] of [
    [{ zone: '', puces: {} }, '{"name":"A"}', TEXTES.revisionCapteurs],
    [{ zone: '', puces: { 0x5f: { 0x0f: 0xbc } } }, '{"name":"A"}', TEXTES.revisionV1ab],
    [{ zone: '{"rev":131}' }, '{"rev":131,"name":"A"}', null],
    [{ zone: '{"na' }, '{"rev":131,"name":"A"}', null],
  ]) {
    const c = await preparer(options);
    const copies = faireCopies('{"name":"A"}');
    const r = await configurer(c, copies);
    assert.equal(c.zone(), zone);
    assert.equal(r.note, note);
    assert.equal(r.echec, false);
    assert.equal(copies.copie, null);
  }
});

test('a zone written elsewhere since the copy: its settings win, the missing ones come back', async () => {
  for (const [avant, apres] of [
    ['{"bc":1.0}', '{"rev":131,"bc":1.0,"name":"A","tc":{"o":-0.5}}'],
    ['{"rev":131,"name":"B" } ', '{"rev":131,"name":"B" ,"tc":{"o":-0.5}}'],
    ['{"tc":1,"name":"B"}', '{"rev":131,"tc":1,"name":"B"}'],
  ]) {
    const c = await preparer({ zone: avant });
    const copies = faireCopies('{"name":"A","tc":{"o":-0.50}}');
    const r = await configurer(c, copies);
    assert.equal(c.zone(), apres);
    assert.equal(r.note, null);
    assert.equal(copies.copie, null);
    // Never erased without all of it in the copy.
    for (const cle of ['name', 'tc', ...(avant.includes('bc') ? ['bc'] : [])]) {
      assert.ok(cle in JSON.parse(copies.gardees.at(-2) ?? '{"name":0,"tc":0,"bc":0}'));
    }
  }
});

test('a copy is waiting and the zone holds a text that is not ours: left as it is', async () => {
  const c = await preparer({ zone: 'board_rev=3' });
  const copies = faireCopies('{"name":"A"}');
  const r = await configurer(c, copies);
  assert.equal(r.note, TEXTES.revisionIllisible);
  assert.equal(c.zone(), 'board_rev=3');
  assert.equal(copies.copie, hexa('{"name":"A"}'));
});

test('a copy is waiting and the zone cannot be read: a failure, the copy is kept', async () => {
  const copies = faireCopies('{"name":"A"}');
  const absente = await preparer({ zone: null });
  assert.equal((await configurer(absente, copies)).echec, true);
  const muette = { arreter: async () => true, executer: async () => ({ erreur: 'OSError' }) };
  assert.equal((await configurer({ repl: muette }, copies)).echec, true);
  assert.equal(copies.copie, hexa('{"name":"A"}'));
  const sans = await configurer({ repl: muette }, faireCopies());
  assert.equal(sans.echec, false);
  assert.equal(sans.note, TEXTES.revisionNonLue);
});

// The first reading gives lue, whatever the board holds.
function malLue(c, lue) {
  let premiere = true;
  return {
    ...c,
    repl: {
      ...c.repl,
      async executer(code, options) {
        if (!premiere) return c.repl.executer(code, options);
        premiere = false;
        options.surSortie(`CAPTEURS V1c\r\nZONE <${hexa(lue)}>\r\n`);
        return { erreur: null, arrete: false };
      },
    },
  };
}

test('a first reading wrongly empty: the real settings are not written over', async () => {
  const vraie = '{"name":"A","tc":{"bme":{"g":1.0}}}';
  const c = malLue(await preparer({ zone: vraie }), '');
  const copies = faireCopies();
  const r = await configurer(c, copies);
  assert.equal(c.zone(), vraie);
  assert.equal(r.note, TEXTES.revisionNonLue);
  assert.equal(copies.copie, null);
  const d = malLue(await preparer({ zone: '{"name":"NEUF"}' }), '');
  const ancienne = faireCopies('{"name":"A"}');
  assert.equal((await configurer(d, ancienne)).echec, true);
  assert.equal(d.zone(), '{"name":"NEUF"}');
  assert.equal(ancienne.copie, hexa('{"name":"A"}'));
});

test('no copy can be kept: a zone with settings is not erased, an empty one is written', async () => {
  const c = await preparer({ zone: '{"name":"A"}' });
  const r = await configurer(c, faireCopies(null, { refus: true }));
  assert.equal(r.note, TEXTES.revisionSansCopie);
  assert.equal(c.zone(), '{"name":"A"}');
  const vide = await preparer();
  assert.equal((await configurer(vide, faireCopies(null, { refus: true }))).ecrite, true);
});

test('a command that never ends: given up after its delay, or as soon as the board leaves', async () => {
  const bloquee = (zone) => {
    const c = malLue({ repl: { arreter: async () => true } }, zone);
    c.repl.executer = ((lire) => (code, options) => {
      if (code.includes('clear_config')) return new Promise(() => {});
      return lire(code, options);
    })(c.repl.executer);
    return c;
  };
  const copies = faireCopies();
  const r = await configurer(bloquee('{"name":"A"}'), copies, { delais: { ecriture: 5 } });
  assert.equal(r.echec, true);
  assert.equal(copies.copie, hexa('{"name":"A"}'));
  let partir = null;
  const perdue = configurer(bloquee('{"name":"A"}'), faireCopies(), {
    surEcriture: () => setTimeout(() => partir()),
    surPerte(fn) {
      partir = fn;
      return () => {};
    },
  });
  assert.equal((await perdue).echec, true);
  const muette = { arreter: async () => true, executer: () => new Promise(() => {}) };
  const lecture = await configurer({ repl: muette }, faireCopies(), { delais: { lecture: 5 } });
  assert.equal(lecture.note, TEXTES.revisionNonLue);
});

test('the code goes first, the other bytes do not change', () => {
  assert.equal(texte(avecRevision(octets(''))), '{"rev":131}');
  assert.equal(texte(avecRevision(octets('{}'))), '{"rev":131}');
  assert.equal(texte(avecRevision(octets(' { "bc": 3 }'))), '{"rev":131, "bc": 3 }');
});

test('what is decided of a board', () => {
  const decide = (capteurs, zone) =>
    decisionRevision({ capteurs, zone: zone === null ? null : octets(zone) });
  assert.equal(texte(decide('V1c', '').ecrire), '{"rev":131}');
  for (const code of [130, 131]) assert.equal(decide('V1c', `{"rev":${code}}`).note, null);
  for (const code of [110, 111, 120, 121]) {
    assert.equal(decide('V1ab', `{"rev":${code}}`).note, null);
    assert.equal(decide('V1c', `{"rev":${code}}`).note, TEXTES.revisionContraire(code));
  }
  for (const code of ['3', '231', '141', 'null', '"131"', '131.5']) {
    const r = decide('V1c', `{"rev":${code}}`);
    assert.match(r.note, /^code de révision .* inconnu$/);
    assert.equal(r.ecrire, undefined);
  }
  assert.equal(decide(null, '{"rev":131}').note, TEXTES.revisionNonVerifiee(131));
  assert.equal(decide('V1ab', '').note, TEXTES.revisionV1ab);
  assert.equal(decide(null, '').note, TEXTES.revisionCapteurs);
  assert.equal(decide('V1c', null).note, TEXTES.revisionSansZone);
  assert.equal(decide('V1c', '[1]').note, TEXTES.revisionIllisible);
  assert.equal(decide('V1c', '{"name":').note, TEXTES.revisionIllisible);
  const longue = (n) => `{"name":"${'x'.repeat(n - 11)}"}`;
  assert.equal(decide('V1c', longue(1013)).ecrire.length, 1023);
  assert.equal(decide('V1c', longue(1014)).note, TEXTES.revisionPleine);
});
