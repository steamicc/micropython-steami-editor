// The simulator under Node, for the *.essai.mjs tests and for the trial of the examples
// (scripts/essai-simulateur.mjs): the real engine and the real library, which
// scripts/simulateur.mjs puts in public/simulateur/.
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { Worker } from 'node:worker_threads';
import { FICHIER_PRINCIPAL } from '../projet/projet.mjs';
import { coteMoteur, creerMemoire } from './memoire.mjs';
import { creerMoteur } from './moteur.mjs';

const DOSSIER = new URL('../../public/simulateur/', import.meta.url);

function verifierDossier() {
  if (existsSync(new URL('lib.json', DOSSIER))) return;
  throw new Error(
    'apps/editor/public/simulateur/ is missing: run "node scripts/simulateur.mjs" in apps/editor (with SIMULATEUR_LIB=<zip> for local sources), or build the editor',
  );
}

export async function charger() {
  verifierDossier();
  const { loadMicroPython } = await import(new URL('micropython.mjs', DOSSIER));
  const { fichiers } = JSON.parse(await readFile(new URL('lib.json', DOSSIER), 'utf8'));
  return { loadMicroPython, fichiers };
}

// A program: its text, { name: text }, or the files of a project, [{ nom, contenu }].
function enProjet(programme) {
  if (Array.isArray(programme)) return programme;
  const textes = typeof programme === 'string' ? { [FICHIER_PRINCIPAL]: programme } : programme;
  return Object.entries(textes).map(([nom, contenu]) => ({ nom, contenu }));
}

// Runs a program (enProjet) in this thread.
// preparer(page): before the engine is loaded; pret(): just before the program runs.
// page: that of a former run, for what the board keeps (its storage).
// Gives { fin, texte, paquets, page, moteur }.
export async function lancer(
  fichiers,
  { preparer = () => {}, pret = () => {}, page = creerMemoire() } = {},
) {
  preparer(page);
  const paquets = [];
  const moteur = await creerMoteur({
    memoire: coteMoteur(page.tampon),
    stockage: page.stockage.tampon,
    charger,
    sortie(texte) {
      paquets.push(texte);
      page.accuser(texte);
    },
  });
  pret();
  const { fin } = moteur.executer(enProjet(fichiers));
  return { fin, paquets, texte: paquets.join('').replaceAll('\r', ''), page, moteur };
}

// The workers of the tests that failed before they ended theirs: they would keep the
// process alive.
const ouverts = new Set();
export const arreterTout = () => Promise.all([...ouverts].map((worker) => worker.terminate()));

// Runs a program in the real worker, while the test plays the page.
export async function lancerDansWorker(
  fichiers,
  { accuser = true, page = creerMemoire(), base = DOSSIER.href } = {},
) {
  verifierDossier();
  const worker = new Worker(new URL('./banc.worker.mjs', import.meta.url));
  ouverts.add(worker);
  worker.on('exit', () => ouverts.delete(worker));
  const messages = [];
  let texte = '';
  let reveiller = () => {};
  worker.on('message', (message) => {
    messages.push(message);
    if (message.type === 'sortie') {
      texte += message.texte.replaceAll('\r', '');
      if (accuser) page.accuser(message.texte);
    }
    reveiller();
  });
  worker.on('error', (err) => {
    messages.push({ type: 'erreur', message: String(err) });
    reveiller();
  });

  // The first message that condition() accepts; the timeout of the test ends a wait
  // that never does.
  async function attendre(condition) {
    for (;;) {
      const trouve = messages.find(condition);
      if (trouve) return trouve;
      await new Promise((resoudre) => (reveiller = resoudre));
    }
  }
  const banc = {
    page,
    messages,
    get texte() {
      return texte;
    },
    attendreTexte: (extrait) => attendre(() => texte.includes(extrait)),
    attendreFin: () => attendre((m) => m.type === 'fin'),
    // What the thread of the program still has: { noms, code } (banc.worker.mjs).
    etat() {
      worker.postMessage({ type: 'etat' });
      return attendre((m) => m.type === 'etat');
    },
    arreter: () => worker.terminate(),
  };
  worker.postMessage({
    type: 'preparer',
    tampon: page.tampon,
    stockage: page.stockage.tampon,
    base,
  });
  const etat = await attendre((m) => ['pret', 'echec', 'erreur'].includes(m.type));
  if (etat.type !== 'pret') {
    await worker.terminate();
    throw new Error(etat.message);
  }
  worker.postMessage({ type: 'executer', fichiers: enProjet(fichiers) });
  return banc;
}
