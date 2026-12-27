import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import * as paquet from './index.mjs';
import {
  ACTIONS,
  ATTENTES,
  REPONSES,
  CODES_DITS,
  accorder,
  dire,
  pourMicropython,
  texteDe,
} from './dits.mjs';

// Des données pour chaque code qui en demande.
const FICHIER = { action: 'ecrire', nom: '/flash/a.py' };
const EXEMPLES = {
  'etape-dependances': { bibliotheques: ['jacdac', 'bme280'] },
  echec: { etape: 'connexion', brut: 'Bad response' },
  'introuvable-micropython': { statut: 404 },
  'telechargement-bibliotheque': { bibliotheque: 'jacdac' },
  'empreinte-bibliotheque': { bibliotheque: 'jacdac', nom: 'jacdac.mpy' },
  'bibliotheques-incompatibles': { une: 'a', autre: 'b', nom: 'c.mpy' },
  'disque-plein': { ...FICHIER, taille: 32 },
  'fichier-absent': FICHIER,
  'est-un-dossier': FICHIER,
  'commande-refusee': { ...FICHIER, brut: 'OSError: 5' },
  'chemin-refuse': { nom: 'a' },
  'nom-refuse': { nom: 'a' },
  'nom-refuse-ram': { nom: 'a' },
  'sans-reponse': { attente: 'invite' },
  'reponse-perdue': FICHIER,
  'reponse-inattendue': { quoi: 'octet', octet: 7 },
};

test('chaque code a une phrase, avec ses données', () => {
  assert.ok(CODES_DITS.length > 50);
  for (const code of CODES_DITS) {
    const donnees = EXEMPLES[code] ?? {};
    const texte = texteDe(dire(code, donnees));
    assert.match(texte, /^[A-ZÀÉ].*[.…)]$/, code);
    assert.doesNotMatch(texte, /undefined|null|\[object|=>/, code);
    // Ni une clé (action, attente…), ni une donnée oubliée.
    for (const [cle, valeur] of Object.entries(donnees)) {
      const estCle = ['action', 'attente', 'quoi', 'etape'].includes(cle);
      for (const v of [valeur].flat()) {
        if (!estCle) assert.ok(texte.includes(String(v)), `${code} : ${cle}`);
      }
    }
  }
});

test('les attentes ont toutes leur texte', () => {
  for (const attente of ATTENTES) assert.match(texteDe(dire('sans-reponse', { attente })), /de l/);
});

test('un code inconnu est refusé, null ne dit rien', () => {
  for (const code of ['inconnu', 'constructor', undefined])
    assert.throws(() => dire(code), /inconnu/);
  assert.equal(texteDe(null), null);
  assert.equal(pourMicropython(null), null);
});

test('un dit ne change pas', () => {
  const dit = dire('sans-carte');
  assert.deepEqual(dit, { code: 'sans-carte', donnees: {} });
  assert.throws(() => {
    dit.donnees.a = 1;
  });
});

test('les phrases exportées sont celles de la table', () => {
  for (const [nom, code] of Object.entries({
    MESSAGE_SANS_CARTE: 'sans-carte',
    MESSAGE_FLASH_EN_COURS: 'flash-en-cours',
    MESSAGE_DEBRANCHEE: 'debranchee',
    MESSAGE_DAPJS_INTROUVABLE: 'dapjs-introuvable',
    MESSAGE_DAPLINK_DECALE: 'daplink-decale',
    TEXTE_ACCES_REFUSE: 'acces-refuse',
    TEXTE_RESET: 'reset',
    TEXTE_APRES_INSTALLATION: 'apres-installation',
    TEXTE_EPINGLAGE_ILLISIBLE: 'epinglage-illisible',
    TEXTE_CARTE_PERDUE: 'carte-perdue',
    TEXTE_CARTE_PRISE: 'carte-prise',
    TEXTE_CARTE_OCCUPEE: 'carte-occupee',
    TEXTE_DAPLINK_REPORTE: 'daplink-reporte',
    TEXTE_DECONNECTEE: 'deconnectee',
    TEXTE_FLASH_PLEINE: 'flash-pleine',
    TEXTE_PREPARATION: 'preparation-carte',
  }))
    assert.equal(paquet[nom], texteDe(dire(code)), nom);
  assert.equal(
    paquet.TEXTE_ACCES_REFUSE_MICROPYTHON,
    texteDe(pourMicropython(dire('acces-refuse'))),
  );
});

test('pourMicropython dit la même chose que traduireMessageCarte', () => {
  let changees = 0;
  for (const code of CODES_DITS) {
    for (const etape of code === 'echec' ? ['connexion', 'televersement'] : [undefined]) {
      const dit = dire(code, { ...EXEMPLES[code], ...(etape && { etape }) });
      const autre = pourMicropython(dit);
      assert.equal(texteDe(autre), paquet.traduireMessageCarte(texteDe(dit)), code);
      assert.equal(autre.code, code);
      if (autre !== dit) changees += 1;
    }
  }
  assert.equal(changees, 7);
});

test('accorder : un dit ne survit pas à sa phrase', () => {
  const paires = { message: 'messageDit' };
  const dit = dire('sans-carte');
  assert.deepEqual(accorder({ message: 'a' }, paires), { message: 'a', messageDit: null });
  assert.deepEqual(accorder({ message: null }, paires), { message: null, messageDit: null });
  const accordee = { message: 'a', messageDit: dit };
  assert.deepEqual(accorder(accordee, paires), accordee);
  assert.deepEqual(accorder({ sortie: 'a' }, paires), { sortie: 'a' });
});

// Une clé inconnue s'afficherait « undefined ».
test('repl.mjs ne donne que des clés connues', async () => {
  const source = await readFile(new URL('repl.mjs', import.meta.url), 'utf8');
  const cles = (motif) => [...source.matchAll(motif)].map(([, cle]) => cle);
  const attentes = cles(/(?:attendreMotif|attendreOctets)\([^;]*?, '([a-z-]+)'\)/g);
  attentes.push(...cles(/(?:d\.reponse|delaiSortie),\s*'([a-z-]+)',?\s*\)/g));
  for (const [vues, connues] of [
    [attentes, ATTENTES],
    [cles(/erreurProtocole\('([^']*)'/g), REPONSES],
    [cles(/action: '([^']*)'/g), ACTIONS],
  ])
    assert.deepEqual([...new Set(vues)].sort(), [...connues].sort());
});

test('un dit fait à la main, et une mise à jour vide', () => {
  const dit = { code: 'sans-carte' };
  assert.equal(texteDe(dit), paquet.MESSAGE_SANS_CARTE);
  assert.equal(pourMicropython(dit).donnees.micropython, true);
  // Le dit d'un hôte, que le paquet ne connaît pas.
  const autre = { code: 'x' };
  assert.equal(pourMicropython(autre), autre);
  assert.equal(accorder(undefined, { message: 'messageDit' }), undefined);
});

// Une phrase écrite sur place n'aurait pas de dit : l'hôte ne pourrait pas la traduire.
test('les erreurs de la carte sont toutes levées avec leur dit', async () => {
  for (const nom of ['carte', 'dependances', 'deroulement', 'repl']) {
    const source = await readFile(new URL(`${nom}.mjs`, import.meta.url), 'utf8');
    const sans = [...source.matchAll(/new Erreur(?:Lecteur|Delai)\((?![^;]*(?:ditDe\(|, dit\)))/g)];
    assert.deepEqual(
      sans.map(({ index }) => source.slice(index, index + 80)),
      [],
      nom,
    );
  }
});

test('le README décrit tous les codes', async () => {
  const lisez = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  const table = lisez.slice(lisez.indexOf('| Codes'), lisez.indexOf('`Object.keys(ECHECS)`'));
  const decrits = table
    .split('\n')
    .filter((l) => l.startsWith('| `'))
    .flatMap((l) => [...l.split('|')[1].matchAll(/`([^`]+)`/g)].map(([, code]) => code));
  assert.deepEqual(decrits.sort(), [...CODES_DITS].sort());
});
