// Tests du décodeur radio du kit cybersécurité.
// Vecteurs `radio_msg.json` copiés depuis steamicc/micropython-steami-lib v0.71.0
// (tests/vectors/radio_msg.json).

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  GENRE_CHAINE,
  GENRE_ENTIER,
  GENRE_FLOTTANT,
  GENRE_TEXTE,
  Reassembleur,
  analyserTrame,
  decoderCorps,
  decrireChampsTrame,
  hexVersOctets,
  octetsVersHex,
  parserLigneSonde,
  trameDepuisWebBluetooth,
} from './decodeur.mjs';

const ici = dirname(fileURLToPath(import.meta.url));
const vecteurs = JSON.parse(readFileSync(join(ici, 'radio_msg.json'), 'utf8'));

describe('vecteurs radio_msg.json (micropython-steami-lib v0.71.0)', () => {
  for (const cas of vecteurs.cases) {
    it(`réassemble le cas « ${cas.name} »`, () => {
      const reasm = new Reassembleur();
      let resultat = null;
      cas.frames_hex.forEach((hex, idx) => {
        const octets = hexVersOctets(hex);
        assert.ok(octets, `hex invalide : ${hex}`);
        resultat = reasm.ajouter(octets, { rssi: -50 - idx, maintenantMs: 1000 + idx * 10 });
        if (idx < cas.frames_hex.length - 1) {
          assert.equal(resultat, null);
        }
      });
      assert.ok(resultat, 'le message doit être complet à la dernière trame');
      assert.equal(resultat.complet, true);
      assert.equal(resultat.groupe, cas.group);
      assert.equal(resultat.expediteurId, cas.sender);
      assert.equal(resultat.numero, cas.msgid);
      assert.equal(resultat.genre, cas.kind);
      assert.equal(octetsVersHex(resultat.corps).toLowerCase(), cas.body_hex);
      assert.equal(resultat.trames.length, cas.frames_hex.length);
      assert.equal(resultat.trames[0].rssi, -50);
    });
  }

  for (const b of vecteurs.bodies) {
    it(`décode le corps genre ${b.kind} (${b.name ?? 'chaîne'} = ${b.value})`, () => {
      const corps = b.body_hex ? hexVersOctets(b.body_hex) : new Uint8Array(0);
      const decode = decoderCorps(b.kind, corps);
      assert.ok(decode);
      assert.equal(decode.nom, b.name);
      const attendu = typeof b.value === 'boolean' ? (b.value ? 1 : 0) : b.value;
      assert.equal(decode.valeur, attendu);
    });
  }
});

describe('trames hors ordre, entrelacées et dédoublonnage', () => {
  it('réassemble des trames reçues dans le désordre', () => {
    const cas = vecteurs.cases.find((c) => c.name === 'utf-8 character across two frames');
    const reasm = new Reassembleur();
    const t0 = hexVersOctets(cas.frames_hex[0]);
    const t1 = hexVersOctets(cas.frames_hex[1]);

    assert.equal(reasm.ajouter(t1, { rssi: -61, maintenantMs: 100 }), null);
    const msg = reasm.ajouter(t0, { rssi: -59, maintenantMs: 150 });
    assert.ok(msg);
    assert.equal(msg.complet, true);
    assert.equal(msg.nomRadio, 'STeaMi-1234');
    assert.equal(msg.valeur, `${'a'.repeat(21)}éb`);
    assert.equal(msg.trames[0].index, 0);
    assert.equal(msg.trames[0].rssi, -59);
    assert.equal(msg.trames[1].index, 1);
    assert.equal(msg.trames[1].rssi, -61);
  });

  it('réassemble deux messages entrelacés de deux expéditeurs différents', () => {
    const casA = vecteurs.cases.find((c) => c.name === 'two chunks, one byte over');
    const casB = vecteurs.cases.find((c) => c.name === 'utf-8 character across two frames');
    const reasm = new Reassembleur();

    assert.equal(reasm.ajouter(hexVersOctets(casA.frames_hex[0]), { maintenantMs: 10 }), null);
    assert.equal(reasm.ajouter(hexVersOctets(casB.frames_hex[0]), { maintenantMs: 20 }), null);
    const msgA = reasm.ajouter(hexVersOctets(casA.frames_hex[1]), { maintenantMs: 30 });
    assert.ok(msgA);
    assert.equal(msgA.expediteurId, casA.sender);
    assert.equal(msgA.valeur, 'abcdefghijklmnopqrstuvw');

    const msgB = reasm.ajouter(hexVersOctets(casB.frames_hex[1]), { maintenantMs: 40 });
    assert.ok(msgB);
    assert.equal(msgB.expediteurId, casB.sender);
    assert.equal(msgB.valeur, `${'a'.repeat(21)}éb`);
  });

  it('dédoublonne pendant 10 s puis accepte de nouveau le même couple (expéditeur, numéro)', () => {
    const cas = vecteurs.cases.find((c) => c.name === 'short string');
    const trame = hexVersOctets(cas.frames_hex[0]);
    const reasm = new Reassembleur({ maxAgeMs: 10000 });

    const premier = reasm.ajouter(trame, { rssi: -50, maintenantMs: 1000 });
    assert.ok(premier);
    assert.equal(premier.valeur, 'hi');

    // Répétitions pendant les 10 s : ignorées.
    assert.equal(reasm.ajouter(trame, { rssi: -52, maintenantMs: 1200 }), null);
    assert.equal(reasm.ajouter(trame, { rssi: -55, maintenantMs: 11000 }), null);

    // Au-delà de 10 s : de nouveau accepté (ex. carte redémarrée).
    const suivant = reasm.ajouter(trame, { rssi: -48, maintenantMs: 11001 });
    assert.ok(suivant);
    assert.equal(suivant.valeur, 'hi');
  });

  it('ignore une trame dupliquée pendant le réassemblage sans fausser le compte', () => {
    const cas = vecteurs.cases.find((c) => c.name === 'two chunks, one byte over');
    const reasm = new Reassembleur();
    const t0 = hexVersOctets(cas.frames_hex[0]);
    const t1 = hexVersOctets(cas.frames_hex[1]);

    assert.equal(reasm.ajouter(t0, { maintenantMs: 10 }), null);
    assert.equal(reasm.ajouter(t0, { maintenantMs: 20 }), null);
    const msg = reasm.ajouter(t1, { maintenantMs: 30 });
    assert.ok(msg);
    assert.equal(msg.valeur, 'abcdefghijklmnopqrstuvw');
  });

  it('signale un message incomplet après expiration et évite un doublon tardif', () => {
    const cas = vecteurs.cases.find((c) => c.name === 'two chunks, one byte over');
    const reasm = new Reassembleur({ maxAgeMs: 10000, delaiIncompletMs: 5000 });
    const t0 = hexVersOctets(cas.frames_hex[0]);

    assert.equal(reasm.ajouter(t0, { rssi: -64, maintenantMs: 1000 }), null);
    assert.deepEqual(reasm.expirer(5999), []);

    const incomplets = reasm.expirer(6000);
    assert.equal(incomplets.length, 1);
    assert.equal(incomplets[0].complet, false);
    assert.equal(incomplets[0].groupe, cas.group);
    assert.equal(incomplets[0].expediteurId, cas.sender);
    assert.equal(incomplets[0].recues, 1);
    assert.equal(incomplets[0].total, 2);
    assert.equal(incomplets[0].trames.length, 1);
    assert.equal(incomplets[0].trames[0].rssi, -64);

    // Une répétition tardive de la trame ne recrée pas un deuxième message incomplet.
    assert.equal(reasm.ajouter(t0, { maintenantMs: 6500 }), null);
    assert.deepEqual(reasm.expirer(12000), []);
  });
});

describe('reconstitution Web Bluetooth', () => {
  it('reconstitue la trame depuis companyId = 0x03 | (groupe << 8) et DataView', () => {
    const cas = vecteurs.cases.find((c) => c.name === 'text value');
    const attendue = hexVersOctets(cas.frames_hex[0]);
    const companyId = attendue[0] | (attendue[1] << 8);
    assert.equal(companyId, 0x03 | (cas.group << 8));

    const suite = new DataView(attendue.buffer, attendue.byteOffset + 2, attendue.byteLength - 2);
    const reconstituee = trameDepuisWebBluetooth(companyId, suite);
    assert.ok(reconstituee);
    assert.deepEqual(reconstituee, attendue);

    const reasm = new Reassembleur();
    const msg = reasm.ajouter(reconstituee, { rssi: -47, maintenantMs: 500 });
    assert.ok(msg);
    assert.equal(msg.groupe, 7);
    assert.equal(msg.nomRadio, 'STeaMi-8000');
    assert.equal(msg.nom, 'name');
    assert.equal(msg.valeur, 'Zoé');
  });

  it('ignore les autres appareils Bluetooth (marqueur différent de 0x03)', () => {
    // Ex. Apple 0x004C, Microsoft 0x0006, trame trop courte.
    assert.equal(trameDepuisWebBluetooth(0x004c, new Uint8Array(10)), null);
    assert.equal(trameDepuisWebBluetooth(0x0006, new Uint8Array(10)), null);
    assert.equal(trameDepuisWebBluetooth(0x0003, new Uint8Array(4)), null); // < 7 octets total
  });
});

describe('analyse de ligne série de la sonde et champs détaillés', () => {
  it('analyse les lignes d état et de trame de la sonde', () => {
    assert.deepEqual(parserLigneSonde('ECOUTEUR READY STeaMi-2C72\r\n'), {
      type: 'prete',
      nom: 'STeaMi-2C72',
    });
    assert.deepEqual(parserLigneSonde('ECOUTEUR OLD_FIRMWARE'), { type: 'firmware_ancien' });
    assert.deepEqual(parserLigneSonde('ECOUTEUR NO_RADIO'), { type: 'sans_radio' });

    const trame = parserLigneSonde('F 0305AE4C0701006869 -54');
    assert.ok(trame);
    assert.equal(trame.type, 'trame');
    assert.equal(trame.rssi, -54);
    assert.equal(octetsVersHex(trame.octets), '0305AE4C0701006869');
  });

  it('rejette les lignes invalides ou hors kit', () => {
    assert.equal(parserLigneSonde(''), null);
    assert.equal(parserLigneSonde('bonjour'), null);
    assert.equal(parserLigneSonde('F 0405AE4C0701006869 -54'), null); // mauvais marqueur
    assert.equal(parserLigneSonde('F 0305AE -54'), null); // trop courte
    assert.equal(parserLigneSonde('F 0305AE4C0701006869 pasunnombre'), null);
  });

  it('décrit les champs bruts d une trame pour l affichage déplié', () => {
    const octets = hexVersOctets('0305ae4c0701006869');
    const champs = decrireChampsTrame(octets);
    assert.ok(champs);
    assert.equal(champs.groupe, 5);
    assert.equal(champs.expediteur, 'STeaMi-4CAE');
    assert.equal(champs.numero, 7);
    assert.equal(champs.index, 0);
    assert.equal(champs.total, 1);
    assert.equal(champs.genre, GENRE_CHAINE);
    assert.equal(champs.morceauHex, '68 69');
  });

  it('rejette les corps malformés et les trames incohérentes', () => {
    assert.equal(analyserTrame(new Uint8Array([0x03, 0, 0, 0, 0, 0x00, 0])), null); // total=0
    assert.equal(analyserTrame(new Uint8Array([0x03, 0, 0, 0, 0, 0x11, 0])), null); // index>=total
    assert.equal(analyserTrame(new Uint8Array([0x03, 0, 0, 0, 0, 0x01, 4])), null); // genre=4
    assert.equal(decoderCorps(GENRE_ENTIER, new TextEncoder().encode('n\0abc')), null);
    assert.equal(decoderCorps(GENRE_FLOTTANT, new TextEncoder().encode('x\0nan')), null);
    assert.equal(decoderCorps(GENRE_FLOTTANT, new TextEncoder().encode('x\0inf')), null);
    assert.equal(decoderCorps(GENRE_TEXTE, new TextEncoder().encode('sans-nul')), null);
    assert.equal(decoderCorps(GENRE_CHAINE, new Uint8Array([0xff, 0xfe])), null);
  });
});
