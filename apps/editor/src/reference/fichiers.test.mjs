import assert from 'node:assert/strict';
import test from 'node:test';
import { CompletionContext } from '@codemirror/autocomplete';
import { completer } from './completion.mjs';
import { etatEssai } from './etatEssai.mjs';
import { fausseApi } from './fausseApi.mjs';
import { apiDuProjet, moduleDuFichier } from './fichiers.mjs';
import { apiValide, signature } from './modele.mjs';

const ROBOT = `"""Robot."""
from machine import Pin

VITESSE = 50
_PRIVE = 1

class Cote:
    GAUCHE = 0
    DROITE = 1

class Robot:
    def __init__(self, i2c, adresse=0x10):
        self.i2c = i2c
        self._cache = None

    @property
    def vitesse(self):
        return 1

    @vitesse.setter
    def vitesse(self, v):
        pass

    @staticmethod
    def version():
        pass

    async def avancer(self, vitesse: int = 50, *, cote=None):
        self.marche = True

    def _interne(self):
        pass

class Petit(Robot):
    def sauter(self):
        pass

def moyenne(*valeurs, arrondi=1, **options):
    return 0
`;

test('a file gives its classes, its functions and its constants', () => {
  const m = moduleDuFichier(ROBOT);
  assert.deepEqual(Object.keys(m.classes), ['Cote', 'Robot', 'Petit']);
  assert.deepEqual(m.constantes, ['VITESSE']);
  assert.deepEqual(m.classes.Cote.constantes, ['GAUCHE', 'DROITE']);
  const { Robot, Petit } = m.classes;
  assert.equal(signature('Robot', Robot.init), 'Robot(i2c, adresse=0x10)');
  assert.deepEqual(Object.keys(Robot.methodes), ['version', 'avancer']);
  assert.equal(signature('avancer', Robot.methodes.avancer), 'avancer(vitesse=50, *, cote=None)');
  assert.deepEqual(Robot.proprietes, ['vitesse', 'i2c', 'marche']);
  assert.deepEqual(Object.keys(Petit.methodes), ['version', 'avancer', 'sauter']);
  assert.equal(signature('Petit', Petit.init), 'Petit(i2c, adresse=0x10)');
  assert.equal(
    signature('moyenne', m.fonctions.moyenne),
    'moyenne(*valeurs, arrondi=1, **options)',
  );
  assert.ok(apiValide({ ...fausseApi(), modules: { robot: m } }));
});

test('a file being written gives what is understood, never an exception', () => {
  for (const code of [
    '',
    'class',
    'class A(',
    'def f(',
    'class A:\n    def',
    '@',
    'x = = 3',
    'é',
  ]) {
    assert.ok(moduleDuFichier(code).classes, code);
  }
  assert.ok(moduleDuFichier('def un(a):\n    pass\n\ndef deux(').fonctions.un);
});

const fichiers = [
  { nom: 'main.py', contenu: 'principal = 1\n' },
  { nom: 'robot.py', contenu: ROBOT },
  { nom: 'notes.txt', contenu: 'rien' },
];

test('the files of the project are modules, but the open one and main.py', () => {
  const siens = (ouvert) =>
    Object.keys(apiDuProjet(fausseApi(), fichiers, ouvert).modules).filter(
      (m) => !fausseApi().modules[m],
    );
  assert.deepEqual(siens('main.py'), ['robot']);
  assert.deepEqual(siens('robot.py'), []);
  // One of them hides the module of MicroPython that has its name.
  const autre = [{ nom: 'random.py', contenu: 'def lancer():\n    pass\n' }];
  const { random } = apiDuProjet(fausseApi(), autre, 'main.py').modules;
  assert.deepEqual(Object.keys(random.fonctions), ['lancer']);
  assert.ok(!apiDuProjet(fausseApi(), autre, 'random.py').modules.random);
});

test('the completion knows them: after the dot, and with their import', () => {
  const source = completer(apiDuProjet(fausseApi(), fichiers, 'main.py'));
  const options = (texte) => {
    const etat = etatEssai(texte);
    return source(new CompletionContext(etat, etat.doc.length, false))?.options ?? [];
  };
  const labels = (texte) => options(texte).map((o) => o.label);
  assert.ok(labels('from robot import Robot\nr = Robot(1)\nr.|').includes('avancer'));
  assert.equal(labels('from robot import Cote\nCote.|')[0], 'GAUCHE');
  assert.deepEqual(options('x = Rob|').find((o) => o.label === 'Robot').importe, {
    module: 'robot',
    nom: 'Robot',
  });
  assert.equal(labels('import |')[0], 'robot');
});
