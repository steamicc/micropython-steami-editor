// Essayer and Envoyer with a program that imports a library: the real sequence of
// the package over a fake board, with the index and the files of a fake site.
import assert from 'node:assert/strict';
import test from 'node:test';
import { TEXTE_CARTE_PRISE, messageSession } from '@steamicc/board-connection/deroulement';
import { ErreurLecteur } from '@steamicc/board-connection/carte-logique';
import { TEXTE_FLASH_PLEINE } from '@steamicc/board-connection/repl';
import { TEXTES } from '../textes/fr.mjs';
import { FORMAT_BIBLIOTHEQUES, creerBibliotheques } from './bibliotheques.mjs';
import { envoyerSurCarte } from './envoi.mjs';
import { arreterEssai, essayerProjet, signalerPerte } from './essai.mjs';
import { carteOccupee, peutArreterEssai, programmeTourne, statutBandeau } from './situation.mjs';
import { BANNIERE, differee, jusqua, preparerCarte } from './fauxFlash.mjs';
import { empreinte } from './firmware.mjs';

const VERSION = 'v0.74.0';
const octets = (texte) => new TextEncoder().encode(texte);
const FICHIERS = { 'jacdac.mpy': octets('M jacdac'), 'jacdac_slider.mpy': octets('M slider') };
const NOMS = Object.keys(FICHIERS);
const ECRITURES = NOMS.map((nom) => `ecrire lib/${nom}`);
const INDEX = {
  format: FORMAT_BIBLIOTHEQUES,
  version: VERSION,
  bibliotheques: [
    {
      nom: 'jacdac',
      fichiers: await Promise.all(
        NOMS.map(async (nom) => ({
          nom,
          taille: FICHIERS[nom].length,
          sha256: await empreinte(FICHIERS[nom]),
        })),
      ),
    },
  ],
};

const projet = (code, autres = {}) => ({
  id: 'p1',
  nom: 'Modules',
  fichiers: Object.entries({ 'main.py': code, ...autres }).map(([nom, contenu]) => ({
    nom,
    contenu,
  })),
});
const JACDAC = projet('import jacdac');

// site.coupe: no network; site.fichiers: a promise that the files wait for.
function preparer(options = {}) {
  const site = { coupe: false, fichiers: null, appels: [] };
  const recuperer = async (url) => {
    site.appels.push(url);
    if (site.coupe) throw new TypeError('offline');
    if (url.endsWith('index.json')) return { ok: true, status: 200, json: async () => INDEX };
    await site.fichiers;
    const contenu = FICHIERS[url.split('/').at(-1)];
    return { ok: true, status: 200, arrayBuffer: async () => contenu.slice().buffer };
  };
  const p = preparerCarte({
    programme: async () => ({ erreur: null, arrete: false }),
    sortie: BANNIERE,
    bibliotheques: creerBibliotheques({
      connues: INDEX.bibliotheques,
      base: '/b/',
      version: VERSION,
      recuperer,
    }),
    ...options,
  });
  const messages = [];
  p.session.abonner((etat) => {
    const message = messageSession(etat);
    if (message !== messages.at(-1)) messages.push(message);
  });
  return { ...p, messages, site };
}
const ecritures = (repl) => repl.journal.filter((l) => l.startsWith('ecrire'));
const lance = (repl) => repl.journal.some((l) => l.startsWith('executer'));
const annonce = (messages) => messages.some((m) => m?.startsWith('Installation de'));

test('Essayer installs the library, then runs; the second time writes and says nothing', async () => {
  const { dependances, messages, repl, site } = preparer();
  assert.equal((await essayerProjet(JACDAC, dependances)).fin, 'lance');
  assert.deepEqual(ecritures(repl), ECRITURES);
  assert.deepEqual(repl.journal.at(-1), 'executer import jacdac');
  assert.ok(messages.includes('Installation de jacdac…'));

  repl.journal.length = 0;
  messages.length = 0;
  site.appels.length = 0;
  assert.equal((await essayerProjet(JACDAC, dependances)).fin, 'lance');
  assert.deepEqual(ecritures(repl), []);
  assert.ok(lance(repl));
  assert.equal(annonce(messages), false);
  assert.deepEqual(site.appels, []);
});

test('Envoyer installs it before the files of the project, in /flash/lib only', async () => {
  const { dependances, messages, repl, session } = preparer();
  await envoyerSurCarte(JACDAC, dependances);
  assert.deepEqual(ecritures(repl), [...ECRITURES, 'ecrire main.py']);
  assert.deepEqual([...repl.flash.keys()], ['main.py']);
  assert.equal(repl.journal.at(-1), 'redemarrer');
  assert.ok(messages.includes('Installation de jacdac…'));
  assert.equal(session.etat.message, 'Programme terminé.');
  assert.deepEqual(
    session.etat.flash.liste.map((f) => f.nom),
    ['lib', 'main.py'],
  );
});

test('the project has its own jacdac.py: nothing is asked nor installed', async () => {
  const { dependances, repl, site } = preparer();
  const sien = projet('import jacdac', { 'jacdac.py': 'x = 1' });
  await essayerProjet(sien, dependances);
  await envoyerSurCarte(sien, dependances);
  assert.deepEqual(repl.bibliotheques.size, 0);
  assert.ok(!repl.journal.includes('empreintes'));
  assert.deepEqual(site.appels, []);
});

test('MicroPython installed in the same click: the library comes after it', async () => {
  const { dependances, repl } = preparer({
    version: 'v0.73.0',
    lib: { 'jacdac.mpy': FICHIERS['jacdac.mpy'] },
    reponse: 'oui',
  });
  const lireVersion = repl.lireVersion;
  repl.lireVersion = async () => (repl.journal.includes('flasher') ? VERSION : lireVersion());
  assert.equal((await essayerProjet(JACDAC, dependances)).fin, 'lance');
  assert.deepEqual(
    repl.journal.filter((l) => /^(flasher|ecrire|executer)/.test(l)),
    ['flasher', ...ECRITURES, 'executer import jacdac'],
  );
});

for (const [action, agir] of [
  ['Essayer', essayerProjet],
  ['Envoyer', envoyerSurCarte],
]) {
  test(`${action} without the index: a plain program goes, a Jacdac one says why, then works`, async () => {
    const { dependances, repl, session, site } = preparer();
    site.coupe = true;
    await agir(projet('print(1)'), dependances);
    assert.equal(session.etat.erreur, null);
    assert.equal(session.etat.message, 'Programme terminé.');

    repl.journal.length = 0;
    const { fin } = await agir(JACDAC, dependances);
    assert.equal(fin, 'erreur');
    assert.equal(
      session.etat.erreur,
      TEXTES.bibliothequesIndisponibles(['jacdac'], TEXTES.bibliothequesReseau),
    );
    assert.deepEqual(ecritures(repl), []);
    assert.equal(lance(repl), false);
    assert.ok(!repl.journal.includes('redemarrer'));

    site.coupe = false;
    await agir(JACDAC, dependances);
    assert.equal(session.etat.erreur, null);
    assert.equal(session.etat.message, 'Programme terminé.');
    assert.equal(repl.bibliotheques.size, 2);
  });

  test(`${action}, a full board: the message, and nothing starts`, async () => {
    const { dependances, repl, session } = preparer({
      avant: async (quoi, nom) => {
        if (nom === 'lib/jacdac_slider.mpy') throw new ErreurLecteur(TEXTE_FLASH_PLEINE);
      },
    });
    assert.equal((await agir(JACDAC, dependances)).fin, 'erreur');
    assert.equal(session.etat.erreur, TEXTE_FLASH_PLEINE);
    assert.equal(lance(repl), false);
    assert.deepEqual([...repl.flash.keys()], []);
  });

  test(`${action}: the board is held during the install, and no program is said to run`, async () => {
    const { carte, dependances, session, site } = preparer();
    const attente = differee();
    site.fichiers = attente.promesse;
    const action1 = agir(JACDAC, dependances);
    await jusqua(() => session.etat.etape === 'dependances');
    const etats = { etatCarte: carte.etat, etatSession: session.etat };
    assert.equal(carteOccupee(etats), true);
    assert.equal(programmeTourne(session.etat), false);
    assert.equal(statutBandeau(carte.etat, session.etat), 'echange');
    assert.equal((await essayerProjet(JACDAC, dependances)).fin, 'occupe');
    attente.resoudre();
    await action1;
    assert.equal(session.etat.message, 'Programme terminé.');
  });

  test(`${action}: Arrêter while the files are downloaded, then while one is written`, async () => {
    const annule = agir === essayerProjet ? TEXTES.essaiAnnule : TEXTES.envoiAnnule;
    const ecriture = differee();
    const { dependances, repl, session, site } = preparer({
      avant: async (quoi, nom) => {
        if (nom === 'lib/jacdac.mpy') await ecriture.promesse;
      },
    });
    site.fichiers = new Promise(() => {}); // never ends
    let action1 = agir(JACDAC, dependances);
    await jusqua(() => session.etat.etape === 'dependances');
    assert.equal(peutArreterEssai(session), true);
    await arreterEssai(session);
    assert.equal((await action1).fin, 'arrete');
    assert.equal(session.etat.etape, 'fini');
    assert.equal(session.etat.message, annule);
    assert.deepEqual(ecritures(repl), []);

    site.fichiers = null;
    action1 = agir(JACDAC, dependances);
    await jusqua(() => session.etat.etape === 'dependances' && !session.etat.telechargement);
    const arret = arreterEssai(session);
    ecriture.resoudre();
    await arret;
    assert.equal((await action1).fin, 'arrete');
    assert.equal(
      session.etat.message,
      agir === essayerProjet ? TEXTES.essaiAnnule : TEXTES.envoiAnnuleProjet,
    );
    // The file on its way ends; the next run writes the other one.
    assert.deepEqual([...repl.bibliotheques.keys()], ['jacdac.mpy']);
    assert.equal(lance(repl), false);
    repl.journal.length = 0;
    await agir(JACDAC, dependances);
    assert.equal(session.etat.message, 'Programme terminé.');
    assert.equal(ecritures(repl)[0], 'ecrire lib/jacdac_slider.mpy');
  });

  test(`${action}: Arrêter while the index is awaited`, async () => {
    const attente = differee();
    const { dependances, repl, session } = preparer({
      bibliotheques: {
        pour: () => ({ liste: [], preparer: () => attente.promesse }),
      },
    });
    const action1 = agir(JACDAC, dependances);
    await jusqua(() => session.etat.etape === 'verification');
    await arreterEssai(session);
    assert.equal(session.etat.etape, 'fini');
    assert.equal(
      session.etat.message,
      agir === essayerProjet ? TEXTES.essaiAnnule : TEXTES.envoiAnnule,
    );
    attente.resoudre();
    assert.equal((await action1).fin, 'abandonne');
    assert.deepEqual(ecritures(repl), []);
  });

  test(`${action}: unplugged while the index is awaited`, async () => {
    const attente = differee();
    const { carte, dependances, repl, session } = preparer({
      bibliotheques: {
        pour: () => ({ liste: [], preparer: () => attente.promesse }),
      },
    });
    const action1 = agir(JACDAC, dependances);
    await jusqua(() => session.etat.etape === 'verification');
    carte.etat = { ...carte.etat, connectee: false };
    signalerPerte(session); // useCarte, when the board leaves
    // At once, the index still awaited.
    assert.equal(session.etat.etape, 'fini');
    assert.equal(session.etat.message, null);
    assert.equal(session.etat.erreur, TEXTES.actionPerdue);
    attente.resoudre();
    assert.equal((await action1).fin, 'abandonne');
    assert.equal(session.etat.erreur, TEXTES.actionPerdue);
    assert.deepEqual(repl.journal, []);
  });

  test(`${action}: unplugged during the install`, async () => {
    const { carte, dependances, session, site } = preparer();
    site.fichiers = new Promise(() => {});
    const action1 = agir(JACDAC, dependances);
    await jusqua(() => session.etat.etape === 'dependances');
    carte.etat = { ...carte.etat, connectee: false };
    signalerPerte(session); // useCarte, when the board leaves
    await action1;
    // Not "the console no longer follows the program": none ran.
    assert.equal(session.etat.message, null);
    assert.equal(session.etat.erreur, TEXTES.actionPerdue);
  });

  test(`${action}: « Préparer les cartes » takes the board during the download`, async () => {
    let prise = false;
    const { dependances, repl, session, site } = preparer({ pileOccupee: () => prise });
    site.fichiers = new Promise(() => {});
    const action1 = agir(JACDAC, dependances);
    await jusqua(() => session.etat.etape === 'dependances');
    prise = true;
    assert.equal((await action1).fin, 'prise');
    assert.equal(session.etat.etape, 'fini');
    assert.equal(
      session.etat.erreur,
      agir === essayerProjet ? TEXTE_CARTE_PRISE : TEXTES.envoiPrise,
    );
    assert.deepEqual(ecritures(repl), []);
    // Held already at the click: nothing is sent, nothing is said.
    repl.journal.length = 0;
    assert.equal((await agir(JACDAC, dependances)).fin, 'occupe');
    assert.deepEqual(repl.journal, []);
  });
}

test('Envoyer: files not replaced, the message says whether a library was written', async () => {
  const { dependances, repl, session } = preparer({
    fichiers: { 'main.py': 'ancien' },
    reponse: 'non',
  });
  await envoyerSurCarte(JACDAC, dependances);
  assert.deepEqual(ecritures(repl), ECRITURES);
  assert.equal(session.etat.message, TEXTES.envoiAnnuleProjet);
  await envoyerSurCarte(JACDAC, dependances);
  assert.deepEqual(ecritures(repl), ECRITURES);
  assert.equal(session.etat.message, TEXTES.envoiAnnule);
});

test('the list of the files, when it is known, gets the new folder before the program starts', async () => {
  const { dependances, repl, session } = preparer();
  await essayerProjet(JACDAC, dependances);
  assert.equal(session.etat.flash ?? null, null); // never read: not read now either
  assert.ok(!repl.journal.includes('lister'));

  repl.vider();
  session.retenir({ flash: { liste: [], aJour: true } });
  await essayerProjet(JACDAC, dependances);
  assert.deepEqual(
    session.etat.flash.liste.map((f) => f.nom),
    ['lib'],
  );
  // The program may have changed them since.
  assert.equal(session.etat.flash.aJour, false);
  assert.ok(
    repl.journal.lastIndexOf('lister') < repl.journal.lastIndexOf('executer import jacdac'),
  );
});
