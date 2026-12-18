import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { COMMANDE_RADIO, decisionRadio, lireRadio } from './radio-repl.mjs';

const EPINGLEE = { version: '1.20.0', secteurs: 20 };

// Fausse connexion : rend la sortie et l'erreur données, garde le code reçu.
function fauxRepl({ sortie = '', erreur = null, rejet = null } = {}) {
  const appels = [];
  return {
    appels,
    async executer(code, { surSortie } = {}) {
      appels.push(code);
      if (rejet) throw rejet;
      // Sortie livrée en deux morceaux, comme la carte.
      surSortie?.(sortie.slice(0, 7));
      surSortie?.(sortie.slice(7));
      return { erreur, arrete: false };
    },
  };
}

const SORTIE_SANS_INFO = 'FUS (1, 2, 0, 0, 0)\r\nPILE (1, 20, 0, 0, 2)\r\n';

describe('lireRadio', () => {
  it('lit les versions du FUS et de la pile, sans secteurs ni type', async () => {
    const repl = fauxRepl({ sortie: SORTIE_SANS_INFO });
    assert.deepEqual(await lireRadio(repl), {
      fus: { majeur: 1, mineur: 2, sous: 0 },
      pile: { version: '1.20.0', secteurs: null, type: null },
    });
  });

  it('envoie une seule commande, sans réinitialisation ni BLE', async () => {
    const repl = fauxRepl({ sortie: SORTIE_SANS_INFO });
    await lireRadio(repl);
    assert.deepEqual(repl.appels, [COMMANDE_RADIO]);
    assert.match(COMMANDE_RADIO, /rfcore_fw_version\(0\)/);
    assert.match(COMMANDE_RADIO, /rfcore_fw_version\(1\)/);
    assert.doesNotMatch(
      COMMANDE_RADIO,
      /reset|bluetooth|active\(|rfcore_sys_hci|\bm\[[^\]]*\]\s*=[^=]|mem32\[[^\]]*\]\s*=[^=]/,
    );
    assert.ok(COMMANDE_RADIO.length < 900);
  });

  it('lit FLASH_IPCCBR (0x5800403c), ne laisse aucun nom dans le REPL et borne les adresses', () => {
    assert.match(COMMANDE_RADIO, /0x5800403c/);
    assert.doesNotMatch(COMMANDE_RADIO, /0x58004060/);
    assert.match(COMMANDE_RADIO, /^del _r$/m);
    assert.match(COMMANDE_RADIO, /except Exception:/);
    assert.match(COMMANDE_RADIO, /0x20030000<=d<=0x20037fdc/);
  });

  it('lit les secteurs et le type quand la carte les donne', async () => {
    const repl = fauxRepl({ sortie: `${SORTIE_SANS_INFO}INFO 20 0x10\r\n` });
    assert.deepEqual((await lireRadio(repl)).pile, {
      version: '1.20.0',
      secteurs: 20,
      type: '0x10',
    });
  });

  it('lit la sortie réelle d’une V1c (MicroPython v0.75.0, pile BLE HCI 1.20.0)', async () => {
    const repl = fauxRepl({
      sortie: 'FUS (1, 2, 0, 0, 0)\r\nPILE (1, 20, 0, 0, 2)\r\nINFO 20 0x2\r\n',
    });
    const lecture = await lireRadio(repl);
    assert.deepEqual(lecture, {
      fus: { majeur: 1, mineur: 2, sous: 0 },
      pile: { version: '1.20.0', secteurs: 20, type: '0x2' },
    });
    assert.equal(decisionRadio(lecture, EPINGLEE), 'a-jour');
  });

  it('ignore une ligne INFO illisible', async () => {
    const repl = fauxRepl({ sortie: `${SORTIE_SANS_INFO}INFO ? ?\r\n` });
    assert.deepEqual((await lireRadio(repl)).pile, {
      version: '1.20.0',
      secteurs: null,
      type: null,
    });
  });

  it('ignore une ligne INFO à 0 secteur', async () => {
    const repl = fauxRepl({ sortie: `${SORTIE_SANS_INFO}INFO 0 0x10\r\n` });
    assert.deepEqual((await lireRadio(repl)).pile, {
      version: '1.20.0',
      secteurs: null,
      type: null,
    });
  });

  it('rend null avec INFO sans les tuples', async () => {
    assert.equal(await lireRadio(fauxRepl({ sortie: 'INFO 20 0x10\r\n' })), null);
  });

  it('ignore le bruit avant les tuples', async () => {
    const repl = fauxRepl({ sortie: `bonjour\r\n>>> \r\n${SORTIE_SANS_INFO}` });
    assert.equal((await lireRadio(repl)).pile.version, '1.20.0');
  });

  it('décode une pile 1.13.0 et un FUS 1.1.0', async () => {
    const repl = fauxRepl({ sortie: 'FUS (1, 1, 0, 0, 0)\r\nPILE (1, 13, 0, 0, 3)\r\n' });
    const lecture = await lireRadio(repl);
    assert.deepEqual(lecture.fus, { majeur: 1, mineur: 1, sous: 0 });
    assert.equal(lecture.pile.version, '1.13.0');
  });

  it('rend null sur NameError ou AttributeError', async () => {
    for (const erreur of [
      "Traceback (most recent call last):\r\n  File \"<stdin>\", line 1, in <module>\r\nAttributeError: 'module' object has no attribute 'rfcore_fw_version'\r\n",
      "NameError: name stm isn't defined\r\n",
      'OSError: [Errno 22] EINVAL\r\n',
    ]) {
      assert.equal(await lireRadio(fauxRepl({ erreur })), null);
    }
  });

  it('rend null quand la sortie est vide ou illisible', async () => {
    assert.equal(await lireRadio(fauxRepl({ sortie: '' })), null);
    assert.equal(await lireRadio(fauxRepl({ sortie: 'FUS ?\r\nPILE ?\r\n' })), null);
  });

  it('rend null quand la connexion échoue', async () => {
    assert.equal(await lireRadio(fauxRepl({ rejet: new Error('perdue') })), null);
  });
});

describe('decisionRadio', () => {
  const lecture = (fus, pile, secteurs = null, type = null) => ({
    fus: { majeur: fus[0], mineur: fus[1], sous: fus[2] ?? 0 },
    pile: { version: pile, secteurs, type },
  });

  it('pile 1.20.0 sans secteurs ni type : a-jour', () => {
    assert.equal(decisionRadio(lecture([1, 2], '1.20.0'), EPINGLEE), 'a-jour');
  });
  it('pile 1.20.0 de 20 secteurs : a-jour', () => {
    assert.equal(decisionRadio(lecture([1, 2], '1.20.0', 20, '0x10'), EPINGLEE), 'a-jour');
  });
  it('pile 1.20.0 de taille différente : a-installer', () => {
    assert.equal(decisionRadio(lecture([1, 2], '1.20.0', 12), EPINGLEE), 'a-installer');
  });
  it('pile 1.13.0 : a-installer', () => {
    assert.equal(decisionRadio(lecture([1, 2], '1.13.0'), EPINGLEE), 'a-installer');
  });
  it('pile absente (0.0.0) : a-installer', () => {
    assert.equal(decisionRadio(lecture([1, 2], '0.0.0'), EPINGLEE), 'a-installer');
  });
  it('FUS 1.1 : fus-ancien', () => {
    assert.equal(decisionRadio(lecture([1, 1], '1.13.0'), EPINGLEE), 'fus-ancien');
  });
  it('FUS 2.0 : fus-inconnu', () => {
    assert.equal(decisionRadio(lecture([2, 0], '1.20.0'), EPINGLEE), 'fus-inconnu');
  });
  it('FUS 0.0 : fus-inconnu', () => {
    assert.equal(decisionRadio(lecture([0, 0], '0.0.0'), EPINGLEE), 'fus-inconnu');
  });
  it('lecture absente ou pile épinglée absente : inconnu', () => {
    assert.equal(decisionRadio(null, EPINGLEE), 'inconnu');
    assert.equal(decisionRadio(lecture([1, 2], '1.20.0'), null), 'inconnu');
  });
  it('pile plus récente que l’épinglée : inconnu', () => {
    assert.equal(decisionRadio(lecture([1, 2], '1.21.0'), EPINGLEE), 'inconnu');
  });
});
