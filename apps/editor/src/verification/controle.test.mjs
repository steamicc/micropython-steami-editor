import assert from 'node:assert/strict';
import test from 'node:test';
import { creerControle } from './controle.mjs';

const FAUTE = { cause: 'ouvert', detail: '(', de: 0, a: 1, ligne: 1, ligneMoteur: 1 };
const INCONNU = {
  code: 'symbolIsUndefined',
  valeurs: ['pritn'],
  regle: 'reportUndefinedVariable',
  de: 0,
  a: 5,
};
const demande = (contenu = 'pritn(1)\n') => ({
  nom: 'main.py',
  contenu,
  fichiers: [],
  curseur: null,
});

// Two engines that answer what the test says, when it says it.
function banc() {
  const appels = { pyright: [], moteur: [] };
  let surPret;
  const moteur = {
    preparer() {},
    verifier: (...recu) => new Promise((repondre) => appels.moteur.push({ recu, repondre })),
    reessayer: () => appels.moteur.push('reessayer'),
    arreter() {},
  };
  const controle = creerControle({
    moteur,
    creerPyright(options) {
      surPret = options.surPret;
      return {
        analyser: (recu) => new Promise((repondre) => appels.pyright.push({ recu, repondre })),
        reessayer: () => appels.pyright.push('reessayer'),
        arreter() {},
      };
    },
  });
  return { controle, ...appels, pret: () => surPret() };
}
const tour = () => new Promise(setImmediate);

test('a mistake: what Pyright found goes to MicroPython, and the names are not told', async () => {
  const { controle, pyright, moteur } = banc();
  const texte = 'print(1\n';
  const reponse = controle.verifier({ ...demande(texte), curseur: 3 });
  assert.equal(pyright[0].recu.contenu, texte);
  const erreur = { code: 'expectedCloseParen', valeurs: [], regle: null, de: 5, a: 6 };
  pyright[0].repondre([erreur, INCONNU]);
  await tour();
  const [lu, curseur, candidate] = moteur[0].recu;
  assert.deepEqual([lu, curseur, candidate.cause, candidate.de], [texte, 3, 'ouvert', 5]);
  moteur[0].repondre({ faute: FAUTE, enCours: true });
  assert.deepEqual(await reponse, { faute: FAUTE, enCours: true, noms: [] });
});

test('a correct program: its unknown names', async () => {
  const { controle, pyright, moteur } = banc();
  const reponse = controle.verifier(demande());
  pyright[0].repondre([INCONNU]);
  await tour();
  assert.equal(moteur[0].recu[2], null);
  moteur[0].repondre({ faute: null, enCours: false });
  assert.deepEqual((await reponse).noms, [{ nom: 'pritn', de: 0, a: 5, genre: 'nom' }]);
});

test('without Pyright, MicroPython alone', async () => {
  const { controle, pyright, moteur } = banc();
  const reponse = controle.verifier(demande());
  pyright[0].repondre(null);
  await tour();
  assert.equal(moteur[0].recu[2], null);
  moteur[0].repondre({ faute: FAUTE, enCours: false });
  assert.deepEqual(await reponse, { faute: FAUTE, enCours: false, noms: [] });
});

test('a text that breaks our reading: MicroPython alone, and the next checks work', async () => {
  const { controle, pyright, moteur } = banc();
  const reponse = controle.verifier(demande());
  pyright[0].repondre([{ code: 'x' }, null]);
  await tour();
  assert.equal(moteur[0].recu[2], null);
  moteur[0].repondre({ faute: FAUTE, enCours: false });
  assert.equal((await reponse).faute, FAUTE);
});

test('a request replaced gives null, during either engine', async () => {
  const { controle, pyright, moteur } = banc();
  const une = controle.verifier(demande('a\n'));
  const deux = controle.verifier(demande('b\n'));
  pyright[0].repondre(null);
  assert.equal(await une, null);
  pyright[1].repondre([]);
  await tour();
  assert.equal(moteur.length, 1);
  const trois = controle.verifier(demande('c\n'));
  moteur[0].repondre({ faute: null, enCours: false });
  assert.equal(await deux, null);
  pyright[2].repondre([]);
  await tour();
  moteur[1].repondre(null);
  assert.equal(await trois, null);
});

test('verifierApres waits for the check under way, and starts again when it is replaced', async () => {
  const { controle, pyright, moteur } = banc();
  const frappe = controle.verifier(demande('a\n'));
  const console_ = controle.verifierApres(demande('console\n'));
  await tour();
  assert.equal(pyright.length, 1);
  const finir = async (faute) => {
    pyright.at(-1).repondre([]);
    await tour();
    moteur.at(-1).repondre({ faute, enCours: false });
    await tour();
  };
  await finir(null);
  assert.notEqual(await frappe, null);
  assert.equal(pyright[1].recu.contenu, 'console\n');
  // A key, meanwhile.
  const autre = controle.verifier(demande('b\n'));
  pyright[1].repondre([]);
  await finir(null);
  assert.notEqual(await autre, null);
  assert.equal(pyright[3].recu.contenu, 'console\n');
  await finir(FAUTE);
  assert.equal((await console_).faute, FAUTE);
});

test('Pyright gets ready late: those who listen check again; both try again online', () => {
  const { controle, pyright, moteur, pret } = banc();
  let fois = 0;
  const arreter = controle.ecouterPret(() => (fois += 1));
  pret();
  arreter();
  pret();
  assert.equal(fois, 1);
  controle.reessayer();
  assert.deepEqual([pyright, moteur], [['reessayer'], ['reessayer']]);
});
