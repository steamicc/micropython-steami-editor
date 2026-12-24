import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { IDBFactory } from 'fake-indexeddb';
import { TEXTES } from '../../textes/fr.mjs';
import { creerExtensions } from './extensions.mjs';
import { ErreurDepot } from './forges.mjs';
import { creerGardees, NOM_BASE } from './gardees.mjs';

const T = TEXTES.simulateurExtensions;
const DEPOT = 'https://github.com/prof/thermo';

// The list of devices, without a radio nor a room: what each one was asked.
function banc({ base = new IDBFactory(), telechargerDepot, catalogue = [] } = {}) {
  const liste = [];
  const lancements = [];
  let suivant = 1;
  const appareils = {
    liste,
    async ajouter({ id, nom, code, note, origine, place }, surPret) {
      const cle = suivant++;
      const appareil = {
        ...{ code, etat: 'marche' },
        relancer(nouveau) {
          appareil.code = nouveau;
          appareil.etat = 'marche';
          lancements.push(nouveau);
        },
      };
      liste.push({
        cle,
        id,
        nom,
        note,
        origine,
        place,
        appareil,
        dire: (dit) => surPret(dit, cle),
      });
      return cle;
    },
    modifier: (cle, champs) => Object.assign(liste.find((a) => a.cle === cle) ?? {}, champs),
  };
  const demandes = [];
  const extensions = creerExtensions({
    ...{ appareils, catalogue, gardees: creerGardees(base) },
    lireSite: async (id) => `// ${id}`,
    telechargerDepot: async (depot, options) => {
      demandes.push({ depot, options });
      return telechargerDepot(demandes.length, options);
    },
  });
  return { base, liste, lancements, demandes, extensions };
}
const fichier = (nom, texte) => ({ nom, lire: async () => texte, relisible: false });
const echec = (code) => {
  throw new ErreurDepot(code);
};

test('by an address: added, named by its code, there again in another visit', async () => {
  const a = banc({ telechargerDepot: () => '// 1' });
  assert.equal(await a.extensions.ajouterParAdresse(` ${DEPOT} `), true);
  assert.equal(a.extensions.demande, null);
  const [{ nom, origine, appareil, dire }] = a.liste;
  assert.deepEqual([nom, appareil.code], ['github.com/prof/thermo', '// 1']);
  assert.deepEqual(origine, { genre: 'depot', lieu: 'github.com/prof/thermo', adresse: DEPOT });
  assert.deepEqual(a.extensions.mes[0].branchements, ['radio'], 'its code has said nothing yet');
  dire({ nom: 'Thermomètre', utile: { modules: ['bluetooth'] }, branchements: [] });
  assert.equal(a.liste[0].nom, 'Thermomètre');
  assert.equal(a.extensions.mes[0].nom, 'Thermomètre');
  // Its writing in the base.
  await new Promise((r) => setTimeout(r, 50));

  const b = banc({ base: a.base, telechargerDepot: () => '// 2' });
  assert.deepEqual(b.extensions.mes, []);
  await b.extensions.preparer();
  const [garde] = b.extensions.mes;
  assert.deepEqual([garde.nom, garde.utile], ['Thermomètre', { modules: ['bluetooth'] }]);
  assert.deepEqual(garde.branchements, []);
  // Added again: the last version.
  await b.extensions.ajouterGardee(garde.cle);
  assert.deepEqual([b.liste[0].appareil.code, b.liste[0].note], ['// 2', null]);
  assert.equal(b.extensions.mes[0].code, '// 2');
  await b.extensions.oublier(garde.cle);
  assert.deepEqual(b.extensions.mes, []);
  const c = banc({ base: a.base });
  await c.extensions.preparer();
  assert.deepEqual(c.extensions.mes, []);
});

test('the forge refuses: the version kept starts, and its row says so', async () => {
  for (const code of ['reseau', 'occupee', 'introuvable']) {
    const a = banc({ telechargerDepot: (n) => (n === 1 ? '// 1' : echec(code)) });
    await a.extensions.ajouterParAdresse(DEPOT);
    await a.extensions.ajouterGardee(a.extensions.mes[0].cle);
    assert.equal(a.demandes[1].options.essais, 1, 'no wait');
    const [, { appareil, note }] = a.liste;
    assert.equal(appareil.code, '// 1');
    assert.ok(note.alerte && note.texte.startsWith(T.erreurs[code]), note.texte);
    assert.match(note.texte, /Version gardée ici le \d\d\/\d\d\/\d{4}\./);
  }
});

test('an address that gives nothing: why, and nothing kept', async () => {
  const a = banc({ telechargerDepot: () => echec('sansFichier') });
  for (const [adresse, code] of [
    ['https://example.org/a/b', 'forge'],
    [DEPOT, 'sansFichier'],
  ]) {
    assert.equal(await a.extensions.ajouterParAdresse(adresse), false);
    assert.deepEqual(a.extensions.demande, { etat: 'erreur', texte: T.erreurs[code] });
  }
  assert.deepEqual([a.liste.length, a.extensions.mes.length, a.demandes.length], [0, 0, 1]);
  a.extensions.annuler();
  assert.equal(a.extensions.demande, null);
});

test('a wait is said, and can be given up', async () => {
  const a = banc({
    telechargerDepot: (_, { surAttente, signal }) =>
      new Promise((_resolve, reject) => {
        surAttente(12_400);
        signal.addEventListener('abort', () => reject(signal.reason));
      }),
  });
  const essai = a.extensions.ajouterParAdresse(DEPOT);
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(a.extensions.demande, { etat: 'telechargement', texte: T.attente(13) });
  a.extensions.annuler();
  assert.equal(await essai, false);
  assert.deepEqual([a.extensions.demande, a.liste.length], [null, 0]);
});

test('« Mettre à jour »: started again only when the code has changed', async () => {
  const codes = ['// 1', '// 1', '// 2', null];
  const a = banc({ telechargerDepot: (n) => codes[n - 1] ?? echec('reseau') });
  await a.extensions.ajouterParAdresse(DEPOT);
  const [appareil] = a.liste;
  await a.extensions.recharger(appareil.cle);
  assert.deepEqual([appareil.note.texte, a.lancements], [T.aJour, []]);
  await a.extensions.recharger(appareil.cle);
  assert.deepEqual([appareil.note.texte, a.lancements], [T.misAJour, ['// 2']]);
  assert.equal(a.extensions.mes[0].code, '// 2');
  await a.extensions.recharger(appareil.cle);
  assert.deepEqual(appareil.note, { texte: T.erreurs.reseau, alerte: true });
  assert.equal(a.lancements.length, 1, 'it goes on');
});

test('a file: the same name takes the place of the one kept, and is read again', async () => {
  const a = banc();
  assert.equal(await a.extensions.ajouterFichier(fichier('t.mjs', '// 1')), true);
  assert.equal(await a.extensions.ajouterFichier(fichier('t.mjs', '// 2')), true);
  assert.equal(a.extensions.mes.length, 1);
  assert.equal(a.extensions.mes[0].code, '// 2');
  assert.equal(a.extensions.relisible(a.liste[0].cle), false);
  await a.extensions.recharger(a.liste[0].cle, fichier('t.mjs', '// 3'));
  assert.deepEqual([a.lancements, a.liste[0].note], [['// 3'], null]);
  await a.extensions.ajouterGardee(a.extensions.mes[0].cle);
  assert.equal(a.liste[2].appareil.code, '// 3');

  let texte = '// a';
  await a.extensions.ajouterFichier({ nom: 'v.mjs', lire: async () => texte, relisible: true });
  const { cle } = a.liste[3];
  assert.ok(a.extensions.relisible(cle));
  texte = '// b';
  await a.extensions.recharger(cle);
  assert.equal(a.lancements.at(-1), '// b');

  await a.extensions.ajouterFichier(fichier('gros.mjs', 'é'.repeat(200_000)));
  assert.equal(a.extensions.demande.texte, T.erreurs.taille);
});

test('taken out of the menu while it runs: its update does not bring it back', async () => {
  const a = banc({ telechargerDepot: (n) => `// ${n}` });
  await a.extensions.ajouterParAdresse(DEPOT);
  await a.extensions.oublier(a.extensions.mes[0].cle);
  await a.extensions.recharger(a.liste[0].cle);
  a.liste[0].dire({ nom: 'Thermo', utile: {} });
  assert.deepEqual([a.lancements, a.extensions.mes], [['// 2'], []]);
});

test('one of the site; without a base, the extensions stay for the visit', async () => {
  const a = banc({ base: null, catalogue: [{ id: 'x', nom: 'X' }] });
  await a.extensions.ajouterDuSite('x');
  assert.deepEqual([a.liste[0].appareil.code, a.liste[0].origine], ['// x', null]);
  await a.extensions.preparer();
  await a.extensions.ajouterFichier(fichier('t.mjs', '// 1'));
  assert.equal(a.extensions.mes.length, 1);
});

test('a base written before the connections is read: those extensions have the radio', async () => {
  const base = new IDBFactory();
  const ancienne = {
    ...{ cle: 'fichier:t.mjs', genre: 'fichier', nom: 'Thermo', utile: { classes: ['Radio'] } },
    ...{ lieu: 't.mjs', adresse: null, code: '// 1', le: 1_797_000_000_000 },
  };
  await new Promise((resolve, reject) => {
    const requete = base.open(NOM_BASE, 1);
    requete.onerror = reject;
    requete.onupgradeneeded = () =>
      requete.result.createObjectStore('extensions', { keyPath: 'cle' }).put(ancienne);
    requete.onsuccess = () => {
      requete.result.close();
      resolve();
    };
  });
  const a = banc({ base });
  await a.extensions.preparer();
  assert.deepEqual(a.extensions.mes, [{ ...ancienne, branchements: ['radio'] }]);
  await a.extensions.ajouterGardee(ancienne.cle);
  assert.equal(a.liste[0].appareil.code, '// 1');
});

test('asked for in the menu of the other place: it goes to its own, and the page says so', async () => {
  const a = banc();
  const { extensions, liste } = a;
  await extensions.ajouterFichier(fichier('t.mjs', '// 1'), 'jacdac');
  assert.equal(extensions.depuis, 'jacdac');
  assert.equal(liste[0].place, 'jacdac', 'nobody knows yet');
  // Its code may never say it, when it has an error: it stays in the menu where it was asked for.
  assert.deepEqual(extensions.mes[0].branchements, ['jacdac']);
  liste[0].dire({ nom: 'Balise', utile: {}, branchements: ['radio'] });
  const { cle } = liste[0];
  assert.deepEqual(extensions.demande, { etat: 'ailleurs', cle, nom: 'Balise', place: 'voisins' });
  assert.equal(extensions.depuis, 'jacdac');
  // Started again: it does not move.
  extensions.annuler();
  liste[0].dire({ nom: 'Balise', utile: {}, branchements: ['radio'] });
  assert.equal(extensions.demande, null);

  // Known from the last time, given again in the other menu: told too.
  await extensions.ajouterFichier(fichier('t.mjs', '// 1'), 'jacdac');
  liste.pop().dire({ nom: 'Balise', utile: {}, branchements: ['radio'] });
  assert.deepEqual([extensions.demande.place, extensions.depuis], ['voisins', 'jacdac']);

  // Its code changes: it goes to the other place.
  await extensions.ajouterFichier(fichier('t.mjs', '// 2'), 'voisins');
  assert.equal(liste[1].place, 'voisins');
  liste[1].dire({ nom: 'Balise', utile: {}, branchements: ['radio', 'jacdac'] });
  assert.equal(extensions.demande.place, 'jacdac');
  await extensions.ajouterGardee('fichier:t.mjs');
  assert.deepEqual([liste[2].place, extensions.depuis], ['jacdac', 'jacdac']);
  assert.equal(extensions.demande, null);
});

test('one of the site is at once at the place that the catalogue says', async () => {
  const catalogue = [{ id: 's', nom: 'Servo', branchements: ['jacdac'] }];
  const a = banc({ catalogue });
  await a.extensions.ajouterDuSite('s');
  assert.equal(a.liste[0].place, 'jacdac');
});
