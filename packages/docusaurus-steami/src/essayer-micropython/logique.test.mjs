// Tests des liens et des bibliothèques du composant EssayerMicroPython (les décisions sur
// la carte sont testées dans le paquet @steamicc/board-connection).
import test from 'node:test';
import assert from 'node:assert/strict';
import { installerDependances } from '@steamicc/board-connection/dependances';

import {
  URL_VITTASCIENCE,
  annexesPourVittascience,
  consoleGardee,
  dependancesPour,
  lienEditeur,
  lienProjet,
  lienVittascience,
  lireDependances,
  modeVittascience,
} from './logique.mjs';

// --- Vittascience -------------------------------------------------------------

function codeDuLien(lien) {
  const url = new URL(lien);
  const valeur = new URLSearchParams(url.hash.slice(1)).get('code');
  assert.match(valeur, /^[A-Za-z0-9_-]*$/);
  return Buffer.from(valeur, 'base64url').toString('utf8');
}

test('lienVittascience : ouvre le mode code de l’interface STeaMi de vittascience.steami.cc', () => {
  const url = new URL(lienVittascience('print(1)\n'));
  assert.equal(url.origin, 'https://vittascience.steami.cc');
  assert.equal(url.pathname, '/steami/');
  assert.equal(url.searchParams.get('mode'), 'code');
  assert.equal(`${url.origin}${url.pathname}${url.search}`, URL_VITTASCIENCE);
});

test('lienVittascience : le mode blocks ouvre l’éditeur de blocs', () => {
  assert.ok(
    lienVittascience('x', [], 'blocks').startsWith(
      'https://vittascience.steami.cc/steami/?mode=blocks#code=',
    ),
  );
  assert.ok(lienVittascience('x').startsWith('https://vittascience.steami.cc/steami/?mode=code#'));
});

test('lienVittascience : un mode inconnu lève une erreur', () => {
  assert.throws(() => lienVittascience('x', [], 'autre'), /mode inconnu/);
});

test('lienVittascience : le programme est retrouvé à l’identique, accents compris', () => {
  const programme = '# Température en °C\nprint("été ✓ 🌡")\n\tx = 1 + 2 / 3\n';
  assert.equal(codeDuLien(lienVittascience(programme)), programme);
});

test('lienVittascience : toutes les longueurs (sans remplissage =)', () => {
  for (const programme of ['', 'a', 'ab', 'abc', 'abcd', '>>>???']) {
    assert.equal(codeDuLien(lienVittascience(programme)), programme);
  }
});

function annexesDuLien(lien) {
  const valeur = new URLSearchParams(new URL(lien).hash.slice(1)).get('files');
  if (valeur === null) return null;
  assert.match(valeur, /^[A-Za-z0-9_-]*$/);
  return JSON.parse(Buffer.from(valeur, 'base64url').toString('utf8'));
}

test('lienVittascience : sans fichiers annexes, pas de paramètre files', () => {
  assert.equal(annexesDuLien(lienVittascience('print(1)\n')), null);
  assert.equal(annexesDuLien(lienVittascience('print(1)\n', [])), null);
});

test('lienVittascience : les fichiers annexes suivent le programme, accents compris', () => {
  const programme = 'from show_lines import show\nshow("été")\n';
  const fichiers = [
    { nom: 'show_lines.py', contenu: 'def show(t):\n    print("✓", t)\n' },
    { nom: 'servo.py', contenu: '' },
  ];
  const lien = lienVittascience(programme, fichiers);
  assert.equal(codeDuLien(lien), programme);
  assert.deepEqual(annexesDuLien(lien), {
    'show_lines.py': 'def show(t):\n    print("✓", t)\n',
    'servo.py': '',
  });
});

test('annexesPourVittascience : modules Python à plat seulement', () => {
  assert.equal(annexesPourVittascience([]), true);
  assert.equal(annexesPourVittascience([{ nom: 'show_lines.py' }, { nom: '_m2.py' }]), true);
  for (const nom of ['data.json', 'lib/servo.py', '2x.py', 'show-lines.py', 'servo.mpy']) {
    assert.equal(annexesPourVittascience([{ nom: 'ok.py' }, { nom }]), false, nom);
  }
});

test('modeVittascience : éditeur de code par défaut, éditeur de blocs avec « blocs »', () => {
  assert.equal(modeVittascience(true), 'code');
  assert.equal(modeVittascience('blocs'), 'blocks');
});

// --- Éditeur en ligne --------------------------------------------------------

test('lienEditeur : ouvre l’aperçu de l’exemple dans python.steami.cc', () => {
  assert.equal(lienEditeur('ecran/montre'), 'https://python.steami.cc/?exemple=ecran/montre');
  const url = new URL(lienEditeur('capteurs/pression-hpa'));
  assert.equal(url.origin, 'https://python.steami.cc');
  assert.equal(url.searchParams.get('exemple'), 'capteurs/pression-hpa');
});

test('lienProjet : le projet reste dans le fragment de l’adresse', () => {
  assert.equal(lienProjet('q1YqU7Iy'), 'https://python.steami.cc/#projet=q1YqU7Iy');
});

test('lienEditeur : un identifiant mal formé lève une erreur', () => {
  for (const id of ['', 'ecran', 'Ecran/montre', 'ecran/a/b', 'ecran/x&y', '../x/y']) {
    assert.throws(() => lienEditeur(id), /identifiant/, id);
  }
});

// --- Bibliothèques -------------------------------------------------------------

test('lireDependances : attribut du plugin, absent ou mal formé', () => {
  assert.deepEqual(lireDependances(undefined), []);
  assert.deepEqual(lireDependances('["jacdac"]'), ['jacdac']);
  for (const valeur of ['', 'jacdac', '{}', '[1]', 'null']) {
    assert.equal(lireDependances(valeur), null, valeur);
  }
});

const INDEX = {
  bibliotheques: { jacdac: [{ nom: 'jacdac.mpy', sha256: 'a'.repeat(64) }] },
  pilotes: {},
};

test('dependancesPour : le tableau attendu par le paquet, sans requête avant lire()', async () => {
  const appels = [];
  const recuperer = async (url, options) => {
    appels.push([url, options.cache]);
    return new Response(new Uint8Array([1, 2, 3]));
  };
  const liste = dependancesPour(['jacdac'], INDEX, '/micropython/lib/', recuperer);
  assert.equal(appels.length, 0);
  assert.equal(liste[0].nom, 'jacdac');
  const [fichier] = liste[0].fichiers;
  assert.equal(fichier.nom, 'jacdac.mpy');
  assert.equal(fichier.sha256, 'a'.repeat(64));
  assert.deepEqual(await fichier.lire(), new Uint8Array([1, 2, 3]));
  assert.deepEqual(appels, [['/micropython/lib/jacdac/jacdac.mpy', 'no-cache']]);
});

test('dependancesPour : aucune bibliothèque, ou absente de l’index', () => {
  assert.deepEqual(dependancesPour([], undefined, '/'), []);
  assert.throws(
    () => dependancesPour(['jacdac'], { bibliotheques: {}, pilotes: {} }, '/'),
    /prebuild/,
  );
  assert.throws(() => dependancesPour(['toString'], INDEX, '/'), /absente/);
});

test('dependancesPour : les pilotes V1a/V1b vont avec chaque envoi, avec leur condition', async () => {
  const appels = [];
  const recuperer = async (url) => {
    appels.push(url);
    return new Response(new Uint8Array([4]));
  };
  const avec = {
    ...INDEX,
    pilotes: { wsen_pads: [{ nom: 'wsen_pads/device.mpy', sha256: 'b'.repeat(64) }] },
  };
  for (const noms of [[], ['jacdac']]) {
    const liste = dependancesPour(noms, avec, '/micropython/lib/', recuperer);
    assert.deepEqual(
      liste.map((d) => [d.nom, d.condition]),
      [...noms.map((n) => [n, undefined]), ['wsen_pads', 'v1ab']],
    );
    await liste.at(-1).fichiers[0].lire();
    assert.equal(appels.at(-1), '/micropython/lib/wsen_pads/wsen_pads/device.mpy');
  }
  assert.deepEqual(dependancesPour([], undefined, '/'), []);
});

// Messages du paquet pour une carte sans la bibliothèque.
async function messageInstallation(recuperer) {
  const repl = { empreintesLib: async () => ({ 'jacdac.mpy': null }) };
  const liste = dependancesPour(['jacdac'], INDEX, '/', recuperer);
  return installerDependances(repl, liste).then(
    () => null,
    (err) => err.message,
  );
}

test('fichier changé ou retiré par un déploiement : recharger la page ; panne : la connexion', async () => {
  assert.match(await messageInstallation(async () => new Response('autre')), /recharger la page/);
  assert.match(
    await messageInstallation(async () => new Response('absent', { status: 404 })),
    /recharger la page/,
  );
  for (const panne of [
    async () => new Response('', { status: 503 }),
    async () => {
      throw new TypeError('Failed to fetch');
    },
  ]) {
    assert.match(await messageInstallation(panne), /vérifier la connexion/);
  }
});

test('la console reste après un programme qui n’a rien affiché', () => {
  const suivre = (etapes, actif = true) =>
    etapes.reduce((gardee, etape) => consoleGardee(gardee, { actif, etape }), false);
  // Arrêté par le lecteur, ou fini seul : la ligne « >>> » sert encore.
  assert.equal(suivre(['connexion', 'programme', 'arret', 'fini']), true);
  assert.equal(suivre(['connexion', 'programme', 'fini']), true);
  // Un essai qui n'a rien lancé ne montre pas une console vide.
  assert.equal(suivre(['connexion', 'fini']), false);
  // Le nouvel essai repart sans console, jusqu'à son programme.
  assert.equal(suivre(['programme', 'fini', 'connexion']), false);
  assert.equal(suivre(['programme', 'fini', 'connexion', 'question']), false);
  // Un autre bloc a pris la carte.
  assert.equal(suivre(['programme', 'fini'], false), false);
});
