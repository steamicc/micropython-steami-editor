// Tests de l'installation des bibliothèques d'un programme (dependances.mjs),
// avec un REPL simulé qui garde les fichiers de /flash/lib en mémoire.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import { ErreurLecteur } from './carte-logique.mjs';
import { installerDependances } from './dependances.mjs';

const octets = (texte) => new TextEncoder().encode(texte);
const sha256 = (contenu) => createHash('sha256').update(contenu).digest('hex');

// REPL simulé : lib associe un nom à son contenu. surEcriture(nom) est appelée
// avant chaque écriture, et peut lever l'erreur de la carte.
function fauxRepl(journal, { lib = {}, surEcriture } = {}) {
  return {
    lib,
    async empreintesLib(noms) {
      journal.push(`empreintesLib ${noms.join(',')}`);
      return Object.fromEntries(noms.map((n) => [n, n in lib ? sha256(lib[n]) : null]));
    },
    async ecrireFichier(chemin, contenu) {
      journal.push(`ecrireFichier ${chemin}`);
      const nom = chemin.slice('/flash/lib/'.length);
      surEcriture?.(nom);
      lib[nom] = contenu;
    },
  };
}

function fichier(journal, nom, contenu = `contenu de ${nom}`, lire) {
  return {
    nom,
    sha256: sha256(contenu),
    lire:
      lire ??
      (async () => {
        journal.push(`lire ${nom}`);
        return octets(contenu);
      }),
  };
}

function jacdac(journal) {
  return {
    nom: 'jacdac',
    fichiers: [fichier(journal, 'jacdac.mpy'), fichier(journal, 'jacdac_slider.mpy')],
  };
}

test('bibliothèque absente : téléchargée en entier, puis écrite dans /flash/lib', async () => {
  const journal = [];
  const repl = fauxRepl(journal);
  const r = await installerDependances(repl, [jacdac(journal)], {
    surEtape: (noms) => journal.push(`étape ${noms}`),
  });
  assert.equal(r, 'installees');
  assert.deepEqual(journal, [
    'empreintesLib jacdac.mpy,jacdac_slider.mpy',
    'étape jacdac',
    'lire jacdac.mpy',
    'lire jacdac_slider.mpy',
    'ecrireFichier /flash/lib/jacdac.mpy',
    'ecrireFichier /flash/lib/jacdac_slider.mpy',
  ]);
  assert.deepEqual(repl.lib['jacdac.mpy'], octets('contenu de jacdac.mpy'));
});

test('bibliothèque déjà installée : une seule commande, ni étape, ni téléchargement', async () => {
  const journal = [];
  const lib = {
    'jacdac.mpy': 'contenu de jacdac.mpy',
    'jacdac_slider.mpy': 'contenu de jacdac_slider.mpy',
  };
  const r = await installerDependances(fauxRepl(journal, { lib }), [jacdac(journal)], {
    surEtape: () => journal.push('étape'),
  });
  assert.equal(r, 'a-jour');
  assert.deepEqual(journal, ['empreintesLib jacdac.mpy,jacdac_slider.mpy']);
});

test('empreinte attendue en majuscules : reconnue', async () => {
  const journal = [];
  const f = fichier(journal, 'a.mpy');
  const lib = { 'a.mpy': 'contenu de a.mpy' };
  const r = await installerDependances(fauxRepl(journal, { lib }), [
    { nom: 'a', fichiers: [{ ...f, sha256: f.sha256.toUpperCase() }] },
  ]);
  assert.equal(r, 'a-jour');
});

test('aucun fichier demandé : rien n’est envoyé à la carte', async () => {
  const journal = [];
  assert.equal(await installerDependances(fauxRepl(journal), []), 'a-jour');
  assert.equal(
    await installerDependances(fauxRepl(journal), [{ nom: 'vide', fichiers: [] }]),
    'a-jour',
  );
  assert.deepEqual(journal, []);
});

test('un seul fichier diffère : lui seul est téléchargé et remplacé ; les autres fichiers restent', async () => {
  const journal = [];
  const lib = {
    'jacdac.mpy': 'contenu de jacdac.mpy',
    'jacdac_slider.mpy': 'ancien',
    'eleve.py': 'x = 1',
  };
  const etapes = [];
  const r = await installerDependances(
    fauxRepl(journal, { lib }),
    [{ nom: 'autre', fichiers: [fichier(journal, 'jacdac.mpy')] }, jacdac(journal)],
    { surEtape: (noms) => etapes.push(noms) },
  );
  assert.equal(r, 'installees');
  assert.deepEqual(journal.slice(1), [
    'lire jacdac_slider.mpy',
    'ecrireFichier /flash/lib/jacdac_slider.mpy',
  ]);
  assert.deepEqual(etapes, [['jacdac']]);
  assert.equal(lib['eleve.py'], 'x = 1');
});

test('empreinte fausse sur le dernier fichier : erreur, rien n’est écrit', async () => {
  const journal = [];
  const bib = jacdac(journal);
  bib.fichiers[1].lire = async () => octets('<!doctype html>');
  await assert.rejects(installerDependances(fauxRepl(journal), [bib]), (err) => {
    assert.ok(err instanceof ErreurLecteur);
    assert.match(err.message, /jacdac_slider\.mpy/);
    assert.match(err.message, /recharger la page/);
    assert.equal(err.raison, 'empreinte');
    return true;
  });
  assert.ok(!journal.some((l) => l.startsWith('ecrireFichier')));
});

test('hors ligne : message en français, rien n’est écrit', async () => {
  const journal = [];
  const bib = jacdac(journal);
  bib.fichiers[1].lire = async () => {
    throw new TypeError('Failed to fetch');
  };
  await assert.rejects(installerDependances(fauxRepl(journal), [bib]), (err) => {
    assert.ok(err instanceof ErreurLecteur);
    assert.equal(
      err.message,
      'Impossible de télécharger la bibliothèque jacdac : vérifier la connexion à Internet, puis réessayer.',
    );
    assert.equal(err.raison, 'telechargement');
    return true;
  });
  assert.ok(!journal.some((l) => l.startsWith('ecrireFichier')));
});

test('arrêt après les empreintes : ni étape, ni téléchargement', async () => {
  const journal = [];
  const r = await installerDependances(fauxRepl(journal), [jacdac(journal)], {
    surEtape: () => journal.push('étape'),
    continuer: () => false,
  });
  assert.equal(r, 'arrete');
  assert.deepEqual(journal, ['empreintesLib jacdac.mpy,jacdac_slider.mpy']);
});

test('arrêt pendant le téléchargement : rien n’est écrit', async () => {
  const journal = [];
  let continuer = true;
  const bib = jacdac(journal);
  bib.fichiers[1].lire = async () => {
    continuer = false;
    return octets('contenu de jacdac_slider.mpy');
  };
  const r = await installerDependances(fauxRepl(journal), [bib], { continuer: () => continuer });
  assert.equal(r, 'arrete');
  assert.ok(!journal.some((l) => l.startsWith('ecrireFichier')));
});

test('arrêt entre deux écritures : l’essai suivant n’écrit que ce qui manque', async () => {
  const journal = [];
  let continuer = true;
  const lib = {};
  const repl = fauxRepl(journal, {
    lib,
    surEcriture: () => {
      continuer = false;
    },
  });
  const options = { continuer: () => continuer };
  assert.equal(await installerDependances(repl, [jacdac(journal)], options), 'arrete');
  assert.deepEqual(Object.keys(lib), ['jacdac.mpy']);

  journal.length = 0;
  const r = await installerDependances(fauxRepl(journal, { lib }), [jacdac(journal)]);
  assert.equal(r, 'installees');
  assert.deepEqual(journal.slice(1), [
    'lire jacdac_slider.mpy',
    'ecrireFichier /flash/lib/jacdac_slider.mpy',
  ]);
});

test('même fichier dans deux bibliothèques : écrit une seule fois si l’empreinte est la même', async () => {
  const journal = [];
  const commun = () => fichier(journal, 'commun.mpy');
  const r = await installerDependances(fauxRepl(journal), [
    { nom: 'a', fichiers: [commun()] },
    { nom: 'b', fichiers: [commun(), fichier(journal, 'b.mpy')] },
  ]);
  assert.equal(r, 'installees');
  assert.deepEqual(journal, [
    'empreintesLib commun.mpy,b.mpy',
    'lire commun.mpy',
    'lire b.mpy',
    'ecrireFichier /flash/lib/commun.mpy',
    'ecrireFichier /flash/lib/b.mpy',
  ]);
});

test('même fichier, empreintes différentes : erreur avant tout envoi (casse ignorée, comme le FAT)', async () => {
  for (const nom of ['commun.mpy', 'Commun.mpy']) {
    const journal = [];
    const bibliotheques = [
      { nom: 'a', fichiers: [fichier(journal, 'commun.mpy', 'un')] },
      { nom: 'b', fichiers: [fichier(journal, nom, 'deux')] },
    ];
    await assert.rejects(installerDependances(fauxRepl(journal), bibliotheques), (err) => {
      assert.ok(err instanceof ErreurLecteur);
      assert.match(err.message, /bibliothèques a et b .*ommun\.mpy/);
      return true;
    });
    assert.deepEqual(journal, []);
  }
});

test('téléchargement sans fin : un arrêt y met fin, rien n’est écrit', async () => {
  const journal = [];
  let continuer = true;
  const bib = jacdac(journal);
  bib.fichiers[0].lire = () => new Promise(() => {});
  setTimeout(() => {
    continuer = false;
  }, 10);
  const r = await installerDependances(fauxRepl(journal), [bib], { continuer: () => continuer });
  assert.equal(r, 'arrete');
  assert.ok(!journal.some((l) => l.startsWith('ecrireFichier')));
});
