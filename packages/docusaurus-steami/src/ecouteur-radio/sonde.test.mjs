// Tests unitaires du pilote de carte sonde USB (sonde.mjs).

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { octetsVersHex } from './decodeur.mjs';
import {
  ErreurSansMicroPython,
  ID_ECOUTEUR,
  MESSAGE_AUTRE_CARTE,
  creerLecteurLignesSonde,
  demarrerSondeArduino,
  demarrerSondeMicroPython,
  reprendreSondeArduino,
  verifierCarteDisponible,
} from './sonde.mjs';

describe('lecteur de lignes série de la sonde', () => {
  it('découpe des morceaux fragmentés et émet les événements attendus', () => {
    const evenements = [];
    const lecteur = creerLecteurLignesSonde({
      surPrete: (nom) => evenements.push({ type: 'prete', nom }),
      surTrame: (octets, rssi) =>
        evenements.push({ type: 'trame', hex: octetsVersHex(octets), rssi }),
      surFirmwareAncien: () => evenements.push({ type: 'firmware_ancien' }),
      surSansRadio: () => evenements.push({ type: 'sans_radio' }),
    });

    const enc = new TextEncoder();
    lecteur.ajouterOctets(enc.encode('ECOUTEUR READY STeaMi-'));
    lecteur.ajouterOctets(enc.encode('2C72\r\nF 0305AE4C0701'));
    lecteur.ajouterOctets(enc.encode('006869 -54\r\nECOUTEUR OLD_FIRMWARE\n'));

    assert.deepEqual(evenements, [
      { type: 'prete', nom: 'STeaMi-2C72' },
      { type: 'trame', hex: '0305AE4C0701006869', rssi: -54 },
      { type: 'firmware_ancien' },
    ]);
  });
});

describe('règle une seule carte à la fois par page', () => {
  it('refuse de prendre la carte si un autre bloc est actif ou occupé', () => {
    assert.equal(
      verifierCarteDisponible({ etatCarte: { connectee: false, occupee: false } }),
      null,
    );
    assert.equal(
      verifierCarteDisponible({
        etatCarte: { connectee: true, occupee: false, programmeActif: 'c04-client' },
      }),
      MESSAGE_AUTRE_CARTE,
    );
    assert.equal(
      verifierCarteDisponible({
        etatCarte: { connectee: true, occupee: false, programmeActif: ID_ECOUTEUR },
      }),
      null,
    );
    assert.equal(
      verifierCarteDisponible({
        etatCarte: { connectee: false, occupee: false },
        sessionMpyOccupee: true,
      }),
      MESSAGE_AUTRE_CARTE,
    );
  });
});

describe('sonde MicroPython et Arduino simulées', () => {
  it('envoie la sonde MicroPython en RAM, reçoit les trames et détecte un firmware ancien', async () => {
    let envoyerSortie = null;
    let arrete = false;
    const carte = {
      etat: { connectee: false, occupee: false, erreur: null },
      async connecter() {
        this.etat.connectee = true;
      },
    };
    const creerRepl = () => ({
      async interrompre() {
        return true;
      },
      executer(_code, { surSortie }) {
        envoyerSortie = surSortie;
        return new Promise(() => {});
      },
      async arreter() {
        arrete = true;
      },
    });

    const trames = [];
    let pret = null;
    let ancien = false;
    const controle = await demarrerSondeMicroPython({
      carte,
      creerRepl,
      code: 'print("sonde")',
      urlDapjs: '/dap.js',
      surPrete: (nom) => {
        pret = nom;
      },
      surTrame: (octets, rssi) => trames.push({ hex: octetsVersHex(octets), rssi }),
      surFirmwareAncien: () => {
        ancien = true;
      },
    });

    envoyerSortie('ECOUTEUR READY STeaMi-1234\r\nF 0300AE4C0701006869 -60\r\n');
    assert.equal(pret, 'STeaMi-1234');
    assert.deepEqual(trames, [{ hex: '0300AE4C0701006869', rssi: -60 }]);

    envoyerSortie('ECOUTEUR OLD_FIRMWARE\r\n');
    assert.equal(ancien, true);
    await controle.arreter();
    assert.equal(arrete, true);
  });

  it('installe la sonde Arduino précompilée et lit la liaison série', async () => {
    let ecouteur = null;
    const carte = {
      etat: { connectee: true, occupee: false, erreur: null },
      ecouterSerie(fn) {
        ecouteur = fn;
        return () => {
          ecouteur = null;
        };
      },
      async televerser(_id, fournirBin) {
        const bin = await fournirBin();
        assert.equal(bin.byteLength, 4);
      },
    };

    const trames = [];
    const controle = await demarrerSondeArduino({
      carte,
      urlDapjs: '/dap.js',
      urlBin: '/exemples-arduino-sample/kit-cyber/ecouteur.bin',
      telecharger: async () => new Uint8Array([1, 2, 3, 4]),
      surTrame: (octets, rssi) => trames.push({ hex: octetsVersHex(octets), rssi }),
    });

    ecouteur(new TextEncoder().encode('F 0300AE4C0701006869 -51\r\n'));
    assert.deepEqual(trames, [{ hex: '0300AE4C0701006869', rssi: -51 }]);
    controle.arreter();
    assert.equal(ecouteur, null);
  });

  it('lève ErreurSansMicroPython quand le REPL ne répond pas', async () => {
    const carte = {
      etat: { connectee: true, occupee: false, erreur: null },
    };
    const creerRepl = () => ({
      async interrompre() {
        return false;
      },
    });
    await assert.rejects(
      demarrerSondeMicroPython({ carte, creerRepl, code: 'print(1)', urlDapjs: '/dap.js' }),
      (err) => err instanceof ErreurSansMicroPython && err instanceof Error,
    );
  });

  it('relance interrompre() pendant la fenêtre avant de conclure', async () => {
    let appels = 0;
    const carte = { etat: { connectee: true, occupee: false, erreur: null } };
    const creerRepl = () => ({
      async interrompre() {
        appels += 1;
        return appels >= 3;
      },
      executer: () => new Promise(() => {}),
      async arreter() {},
    });
    await demarrerSondeMicroPython({
      carte,
      creerRepl,
      code: 'print(1)',
      urlDapjs: '/dap.js',
      fenetreInvite: 5000,
      delaiRelance: 1,
    });
    assert.equal(appels, 3);
  });

  it('conclut « sans MicroPython » seulement la fenêtre écoulée', async () => {
    let appels = 0;
    const carte = { etat: { connectee: true, occupee: false, erreur: null } };
    const creerRepl = () => ({
      async interrompre() {
        appels += 1;
        return false;
      },
    });
    await assert.rejects(
      demarrerSondeMicroPython({
        carte,
        creerRepl,
        code: 'print(1)',
        urlDapjs: '/dap.js',
        fenetreInvite: 30,
        delaiRelance: 5,
      }),
      ErreurSansMicroPython,
    );
    assert.ok(appels >= 2);
  });

  it('lève une erreur ordinaire si la carte est débranchée pendant l’attente', async () => {
    const carte = { etat: { connectee: true, occupee: false, erreur: null } };
    const creerRepl = () => ({
      async interrompre() {
        carte.etat.connectee = false;
        return false;
      },
    });
    await assert.rejects(
      demarrerSondeMicroPython({
        carte,
        creerRepl,
        code: 'print(1)',
        urlDapjs: '/dap.js',
        fenetreInvite: 5000,
        delaiRelance: 1,
      }),
      (err) => err instanceof Error && !(err instanceof ErreurSansMicroPython),
    );
  });
});

describe('reprise de la sonde Arduino déjà installée', () => {
  it('redémarre la carte et lit ECOUTEUR READY sans téléverser', async () => {
    let ecouteur = null;
    let redemarree = false;
    let televerse = false;
    const carte = {
      etat: { connectee: true, occupee: false, erreur: null, programmeActif: ID_ECOUTEUR },
      ecouterSerie(fn) {
        ecouteur = fn;
        return () => {
          ecouteur = null;
        };
      },
      async redemarrer() {
        redemarree = true;
      },
      async televerser() {
        televerse = true;
      },
    };
    let nom = null;
    const trames = [];
    const controle = await reprendreSondeArduino({
      carte,
      surPrete: (n) => {
        nom = n;
      },
      surTrame: (octets, rssi) => trames.push({ hex: octetsVersHex(octets), rssi }),
    });
    assert.equal(redemarree, true);
    assert.equal(televerse, false);
    ecouteur(
      new TextEncoder().encode('ECOUTEUR READY STeaMi-1234\r\nF 0300AE4C0701006869 -51\r\n'),
    );
    assert.equal(nom, 'STeaMi-1234');
    assert.equal(trames.length, 1);
    controle.arreter();
    assert.equal(ecouteur, null);
  });
});
