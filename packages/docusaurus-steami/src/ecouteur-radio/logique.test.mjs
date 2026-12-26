// Tests unitaires de la logique pure de <EcouteurRadio> (logique.mjs).

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { GENRE_CHAINE, GENRE_ENTIER, GENRE_TEXTE, hexVersOctets } from './decodeur.mjs';
import {
  CLE_FILTRE_GROUPE,
  LIMITE_MESSAGES,
  ajouterMessages,
  construireCsv,
  construireJson,
  sondeUsbDisponible,
  enregistrerFiltreStocke,
  etatWebBluetooth,
  filtrerMessages,
  formaterEcouleSecondes,
  indiceCouleurGroupe,
  lireFiltreStocke,
  texteLigneMessage,
} from './logique.mjs';

function fauxMessage(overrides = {}) {
  return {
    id: 1,
    complet: true,
    corpsValide: true,
    groupe: 0,
    expediteurId: 0x4cae,
    expediteur: '4CAE',
    nomRadio: 'STeaMi-4CAE',
    numero: 7,
    genre: GENRE_TEXTE,
    nom: 'demande_solde',
    valeur: 'abcdef',
    texteValeur: 'abcdef',
    trames: [
      {
        index: 0,
        total: 1,
        octets: hexVersOctets('0300ae4c07010364656d616e64655f736f6c646500616263646566'),
        rssi: -54,
        recueA: 1000,
      },
    ],
    recuA: 1000,
    ...overrides,
  };
}

describe('détection Web Bluetooth', () => {
  it('distingue disponible, sans_scan et absent', () => {
    assert.equal(etatWebBluetooth(null), 'absent');
    assert.equal(etatWebBluetooth({}), 'absent');
    assert.equal(etatWebBluetooth({ bluetooth: {} }), 'sans_scan');
    assert.equal(etatWebBluetooth({ bluetooth: { requestLEScan() {} } }), 'disponible');
  });
});

describe('filtre de groupe et stockage', () => {
  it('filtre par groupe et compte les messages masqués des autres groupes', () => {
    const msgs = [
      fauxMessage({ id: 1, groupe: 0 }),
      fauxMessage({ id: 2, groupe: 3 }),
      fauxMessage({ id: 3, groupe: 0 }),
      fauxMessage({ id: 4, groupe: 12 }),
    ];
    const tous = filtrerMessages(msgs, 'tous');
    assert.equal(tous.visibles.length, 4);
    assert.equal(tous.masques, 0);
    assert.deepEqual(tous.groupesPresents, [0, 3, 12]);

    const g0 = filtrerMessages(msgs, '0');
    assert.equal(g0.visibles.length, 2);
    assert.equal(g0.masques, 2);
    assert.deepEqual(g0.groupesPresents, [0, 3, 12]);
  });

  it('mémorise et valide le filtre dans le stockage', () => {
    const mem = new Map();
    const stockage = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, v),
    };
    assert.equal(lireFiltreStocke(stockage), 'tous');
    enregistrerFiltreStocke(stockage, '7');
    assert.equal(mem.get(CLE_FILTRE_GROUPE), '7');
    assert.equal(lireFiltreStocke(stockage), '7');
    mem.set(CLE_FILTRE_GROUPE, '999');
    assert.equal(lireFiltreStocke(stockage), 'tous');
  });

  it('attribue un indice de couleur stable par groupe', () => {
    assert.equal(indiceCouleurGroupe(0), 0);
    assert.equal(indiceCouleurGroupe(8), 0);
    assert.equal(indiceCouleurGroupe(3), 3);
  });
});

describe('limite à 5 000 messages', () => {
  it('retire les plus anciens au-delà de la limite et active le drapeau tronque', () => {
    assert.equal(LIMITE_MESSAGES, 5000);
    const existants = [fauxMessage({ id: 1 }), fauxMessage({ id: 2 }), fauxMessage({ id: 3 })];
    const res = ajouterMessages(existants, [fauxMessage({ id: 4 }), fauxMessage({ id: 5 })], 4);
    assert.equal(res.tronque, true);
    assert.deepEqual(
      res.messages.map((m) => m.id),
      [2, 3, 4, 5],
    );
  });
});

describe('export CSV et JSON', () => {
  it('produit un CSV avec BOM, temps écoulé, trames hex et RSSI', () => {
    const m1 = fauxMessage({
      recuA: 1700000000000,
      genre: GENRE_CHAINE,
      nom: null,
      valeur: 'bonjour, "tout" le monde',
      texteValeur: 'bonjour, "tout" le monde',
    });
    const m2 = fauxMessage({
      recuA: 1700000002500,
      groupe: 4,
      genre: GENRE_ENTIER,
      nom: 'solde',
      valeur: 125,
      texteValeur: '125',
    });
    const csv = construireCsv([m1, m2], 1700000000000);
    assert.ok(
      csv.startsWith('\uFEFFheure,ecoule_s,groupe,expediteur,statut,genre,nom,valeur,trames,rssi'),
    );
    assert.ok(csv.includes('"bonjour, ""tout"" le monde"'));
    assert.ok(csv.includes('2.500,4,STeaMi-4CAE,complet,entier,solde,125'));
    assert.ok(csv.includes('-54'));
  });

  it('produit un JSON structuré avec temps écoulé et trames brutes', () => {
    const m = fauxMessage({ recuA: 2500 });
    const data = JSON.parse(construireJson([m], 1000));
    assert.equal(data.length, 1);
    assert.equal(data[0].ecoule_ms, 1500);
    assert.equal(data[0].expediteur, 'STeaMi-4CAE');
    assert.equal(data[0].contenu, 'demande_solde = abcdef');
    assert.equal(data[0].trames[0].rssi, -54);
  });

  it('formate correctement le temps écoulé et le texte d un message incomplet', () => {
    assert.equal(formaterEcouleSecondes(1234), '1.234');
    const incomplet = fauxMessage({ complet: false, recues: 1, total: 3 });
    assert.equal(texteLigneMessage(incomplet), 'Message incomplet (1/3 trames reçues)');
  });
});

describe('sondeUsbDisponible', () => {
  it('vrai avec WebUSB dans la fenêtre principale', () => {
    assert.equal(sondeUsbDisponible({ usb: {} }, true), true);
  });
  it('faux sans WebUSB (Firefox, Safari)', () => {
    assert.equal(sondeUsbDisponible({}, true), false);
    assert.equal(sondeUsbDisponible(null, true), false);
  });
  it('faux dans une iframe', () => {
    assert.equal(sondeUsbDisponible({ usb: {} }, false), false);
  });
});
