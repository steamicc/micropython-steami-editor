import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serviceDe, valeurDe } from '@steamicc/board-connection/jacdac-services';
import { TEXTES_JACDAC } from '@steamicc/board-connection/jacdac-textes';
import {
  DUREE_MS,
  bulleDe,
  creerHistorique,
  echelleDe,
  genreDe,
  mesureDe,
  partDe,
  repartir,
  seTrace,
} from './mesures.mjs';

const TEMPERATURE = 0x1421bac7;
const LUMIERE = 0x17dc9a1c;
const SERVO = 0x12fc9103;
const ACCELEROMETRE = 0x1f140409;
const RELAIS = 0x183fe656;
const ALIMENTATION = 0x1fa4c95a;
const VIBREUR = 0x183fc4a2;
const LED = 0x1609d4f0;

const lire = (classe, texte, plus) => mesureDe({ classe, valeur: { texte, ...plus } });

test('chaque service que la liaison sait lire a son dessin', () => {
  const noms = Object.values(TEXTES_JACDAC.services).length - 1; // sans le service de contrôle
  const classes = [
    0x1f140409, 0x1421bac7, 0x16c810b8, 0x183fc4a2, 0x1473a263, 0x17dc9a1c, 0x126c4cb2, 0x12fe180f,
    0x1d4aa3b3, 0x1fa4c95a, 0x183fe656, 0x1609d4f0, 0x126f00e0, 0x10fa29c9, 0x12fc9103, 0x1f274746,
    0x1e9778c5, 0x141a6b8a,
  ];
  assert.equal(classes.length, noms);
  for (const classe of classes) {
    assert.ok(serviceDe(classe));
    assert.notEqual(genreDe(classe), 'inconnu');
  }
  assert.equal(genreDe(0x12345678), 'inconnu');
  assert.equal(seTrace(0x12345678), false);
});

test('les mesures sont celles des textes de la liaison', () => {
  // 0x101 d'un capteur de lumière, à moitié : ce que la page reçoit vraiment.
  assert.equal(mesureDe({ classe: LUMIERE, valeur: valeurDe(LUMIERE, 0x101, [0x00, 0x80]) }), 50);
  assert.equal(lire(TEMPERATURE, '-3,5 °C'), -3.5);
  assert.equal(lire(SERVO, '90°, activé'), 90);
  assert.equal(lire(SERVO, 'activé'), null);
  assert.deepEqual(lire(ACCELEROMETRE, 'x 0,01 g, y -0,15 g, z -0,96 g'), [0.01, -0.15, -0.96]);
  assert.equal(lire(RELAIS, 'activé'), 1);
  assert.equal(lire(RELAIS, 'désactivé'), 0);
  assert.equal(lire(ALIMENTATION, 'surcharge'), 2);
  assert.equal(lire(VIBREUR, 'une vibration de 200 ms à 60 %'), 1);
  assert.equal(lire(VIBREUR, TEXTES_JACDAC.finVibration), 0);
  assert.deepEqual(lire(LED, '1 couleur', { couleurs: ['rgb(1, 2, 3)'] }), ['rgb(1, 2, 3)']);
  assert.equal(mesureDe({ classe: LUMIERE, valeur: null }), null);
});

test('l’échelle est fixe, ou s’agrandit par bonds', () => {
  assert.equal(echelleDe(LUMIERE, [3]).texte, '0 à 100\u00a0%');
  assert.equal(echelleDe(TEMPERATURE, [21.4, 22.6]).texte, '20 à 25\u00a0°C');
  assert.equal(echelleDe(TEMPERATURE, [19.9, 20.1]).texte, '15 à 25\u00a0°C');
  assert.equal(echelleDe(TEMPERATURE, [20]).texte, '20 à 25\u00a0°C');
  assert.equal(echelleDe(SERVO, [10, 170]).texte, '0 à 180°');
  assert.equal(echelleDe(SERVO, [-45, 45]).texte, '-90 à 90°');
  assert.equal(echelleDe(ACCELEROMETRE, [[0, 0, -3.2]]).texte, '-4 à 2\u00a0g');
  assert.equal(echelleDe(RELAIS, [1]).texte, null);
  assert.equal(partDe(45, { min: -90, max: 90 }), 0.75);
  assert.equal(partDe(200, { min: 0, max: 100 }), 1);
});

test('la bulle va vers le côté haut, sans sortir du niveau', () => {
  assert.ok(bulleDe([0, 0, -1]).every((v) => v === 0));
  const [droite] = bulleDe([-0.7, 0, -0.7]); // bord gauche en bas
  assert.equal(droite, 0.7);
  const [, bas] = bulleDe([0, 0.7, -0.7]); // bord bas en bas
  assert.equal(bas, -0.7);
  assert.deepEqual(bulleDe([-3, 4, 0]), [0.6, -0.8]);
});

test('un long ruban se dessine d’un bout à l’autre', () => {
  assert.deepEqual(repartir(['a', 'b'], 8), ['a', 'b']);
  assert.deepEqual(repartir(['a'], 3), ['a', 'a', 'a']);
  const couleurs = Array.from({ length: 32 }, (_, i) => i);
  assert.deepEqual(repartir(couleurs, 3), [0, 16, 31]);
});

function historiqueEssaye() {
  let t = 0;
  const historique = creerHistorique({ maintenant: () => t });
  return {
    historique,
    a(ms, texte) {
      t = ms;
      if (texte === undefined) return;
      const service = { index: 1, classe: LUMIERE, valeur: texte && { texte } };
      historique.noter([{ id: 'ab', services: [service] }]);
    },
    points: () => historique.points('ab 1').map(({ x, v }) => [Math.round(x * DUREE_MS), v]),
  };
}

test('une valeur qui dure fait une marche, des valeurs serrées une pente', () => {
  const { a, points } = historiqueEssaye();
  a(0, '10 %');
  a(20_000, '50 %');
  a(20_100, '60 %');
  a(30_000);
  assert.deepEqual(points(), [
    [0, 10],
    [19_950, 10],
    [20_000, 50],
    [20_100, 60],
    [30_000, 60],
  ]);
});

test('la fenêtre garde la valeur d’avant son début', () => {
  const { a, points } = historiqueEssaye();
  a(0, '10 %');
  a(5_000, '20 %');
  a(50_000, '30 %');
  assert.deepEqual(points(), [
    [0, 20],
    [29_950, 20],
    [30_000, 30],
    [30_000, 30],
  ]);
});

test('le temps s’arrête avec le programme, et un module parti est oublié', () => {
  const { historique, a, points } = historiqueEssaye();
  a(0, '10 %');
  a(10_000);
  historique.marcher(false);
  a(90_000);
  assert.equal(historique.instant(), 10_000);
  assert.equal(points().length, 2);
  historique.marcher(true);
  assert.equal(historique.instant(), 90_000);
  historique.noter([]);
  assert.deepEqual(points(), []);
});
