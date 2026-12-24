import assert from 'node:assert/strict';
import test from 'node:test';
import { creerControle } from './controle.mjs';

const FAUTE = { cause: 'ouvert', detail: '(', de: 0, a: 1, ligne: 1, ligneMoteur: 1 };
const INCONNU = { sorte: 'nom', nom: 'pritn', de: 0, a: 5 };
const demande = (contenu = 'pritn(1)\n') => ({
  nom: 'main.py',
  contenu,
  fichiers: [],
  curseur: null,
  montree: null,
});

const PRITN = { nom: 'pritn', de: 0, a: 5, aide: 'proche', proposition: 'print', objet: null };
const NOMS = { duProgramme: () => [PRITN] };
// The same, as the mistake to show.
const FAUTE_PRITN = {
  ...{ cause: 'nomInconnu', detail: 'pritn', de: 0, a: 5, ligne: 1, ligneMoteur: null },
  ...{ aide: 'proche', proposition: 'print', objet: null },
};

// Two engines that answer what the test says, when it says it. noms: the unknown names, there from
// the start; null: chargements.at(-1) brings them.
function banc(noms = NOMS) {
  const chargements = [];
  let deja = noms;
  const chargeurNoms = {
    deja: () => deja,
    charger: () =>
      new Promise((resolve) => {
        chargements.push((venus) => resolve((deja = venus)));
      }),
  };
  const appels = { chercheur: [], moteur: [] };
  let surPret;
  const moteur = {
    preparer() {},
    verifier: (...recu) => new Promise((repondre) => appels.moteur.push({ recu, repondre })),
    reessayer: () => appels.moteur.push('reessayer'),
    arreter() {},
  };
  const controle = creerControle({
    moteur,
    chargeurNoms,
    creerChercheur(options) {
      surPret = options.surPret;
      return {
        analyser: (recu) => new Promise((repondre) => appels.chercheur.push({ recu, repondre })),
        reessayer: () => appels.chercheur.push('reessayer'),
        arreter() {},
      };
    },
  });
  return { controle, ...appels, chargements, pret: () => surPret() };
}
const tour = () => new Promise(setImmediate);

test('a mistake: what the checker found goes to MicroPython, and the names are not told', async () => {
  let demandes = 0;
  const { controle, chercheur, moteur } = banc({ duProgramme: () => ((demandes += 1), [PRITN]) });
  const texte = 'print(1\n';
  const reponse = controle.verifier({ ...demande(texte), curseur: 3 });
  assert.equal(chercheur[0].recu.contenu, texte);
  const erreur = { sorte: 'signeOuvert', de: 5, a: 6 };
  chercheur[0].repondre([erreur, INCONNU]);
  await tour();
  const [lu, curseur, candidate] = moteur[0].recu;
  assert.deepEqual([lu, curseur, candidate.cause, candidate.de], [texte, 3, 'ouvert', 5]);
  moteur[0].repondre({ faute: FAUTE, enCours: true });
  assert.deepEqual(await reponse, { faute: FAUTE, enCours: true });
  assert.equal(demandes, 0);
});

test('a correct program: its unknown name, with its advice, is the mistake', async () => {
  const recus = [];
  const { controle, chercheur, moteur } = banc({
    duProgramme: (...recu) => (recus.push(recu), [PRITN]),
  });
  const reponse = controle.verifier(demande());
  chercheur[0].repondre([INCONNU]);
  await tour();
  assert.equal(moteur[0].recu[2], null);
  moteur[0].repondre({ faute: null, enCours: false });
  assert.deepEqual(await reponse, { faute: FAUTE_PRITN, enCours: false });
  const { nom, contenu, fichiers } = demande();
  assert.deepEqual(recus, [[[INCONNU], { nom, contenu, fichiers }, { max: 20 }]]);
});

// The answer of a check of a correct program with an unknown name.
async function verifier({ controle, chercheur, moteur }) {
  const reponse = controle.verifier(demande());
  chercheur.at(-1).repondre([INCONNU]);
  await tour();
  moteur.at(-1).repondre({ faute: null, enCours: false });
  return reponse;
}

test('one unknown name: the first one, or the one shown while it is still unknown', async () => {
  // Two on the first line, one on the second.
  const contenu = 'pritn(foo)\npritn(2)\n';
  const un = (nom, de) => ({ ...PRITN, nom, de, a: de + nom.length });
  const noms = [un('pritn', 0), un('foo', 6), un('pritn', 11)];
  const lire = async (montree, curseur = null) => {
    const essai = banc({ duProgramme: () => noms });
    const reponse = essai.controle.verifier({ ...demande(contenu), montree, curseur });
    essai.chercheur[0].repondre([INCONNU]);
    await tour();
    essai.moteur[0].repondre({ faute: null, enCours: false });
    const { faute, enCours } = await reponse;
    return [faute.detail, faute.de, faute.ligne, enCours];
  };
  const montree = (detail, de) => ({ ...FAUTE_PRITN, detail, de });
  assert.deepEqual(await lire(null), ['pritn', 0, 1, false]);
  assert.deepEqual(await lire(montree('foo', 6)), ['foo', 6, 1, false]);
  assert.deepEqual(await lire(montree('pritn', 11)), ['pritn', 11, 2, false]);
  assert.deepEqual(await lire(montree('pritn', 12)), ['pritn', 0, 1, false]);
  assert.deepEqual(await lire(montree('bar', 6)), ['pritn', 0, 1, false]);
  assert.deepEqual(await lire({ ...FAUTE, de: 6 }), ['pritn', 0, 1, false]);
  // Being written: the cursor is on its line, whole.
  for (const [curseur, enCours] of [
    [0, true],
    [10, true],
    [11, false],
  ])
    assert.equal((await lire(null, curseur))[3], enCours, curseur);
  assert.equal((await lire(montree('pritn', 11), 11))[3], true);
});

test('the names load with the first check, before one is needed', async () => {
  const { controle, chargements } = banc(null);
  assert.equal(chargements.length, 0);
  controle.verifier(demande('x = 1\n'));
  controle.verifier(demande('x = 2\n'));
  assert.equal(chargements.length, 1);
});

test('the names are not there yet: no wait, and those who listen check again once', async () => {
  const essai = banc(null);
  let fois = 0;
  essai.controle.ecouterPret(() => (fois += 1));
  for (let i = 0; i < 2; i += 1)
    assert.deepEqual(await verifier(essai), { faute: null, enCours: false });
  assert.equal(fois, 0);
  essai.chargements.forEach((venir) => venir(NOMS));
  await tour();
  assert.equal(fois, 1);
  assert.deepEqual((await verifier(essai)).faute, FAUTE_PRITN);
});

test('the names could not be loaded: a check that needs them asks again', async () => {
  const essai = banc(null);
  let fois = 0;
  essai.controle.ecouterPret(() => (fois += 1));
  await verifier(essai);
  essai.chargements.forEach((venir) => venir(null));
  await tour();
  assert.equal(fois, 0);
  const avant = essai.chargements.length;
  // Nothing to confirm: no request.
  const reponse = essai.controle.verifier(demande('x = 1\n'));
  essai.chercheur.at(-1).repondre([]);
  await tour();
  essai.moteur.at(-1).repondre({ faute: null, enCours: false });
  await reponse;
  assert.equal(essai.chargements.length, avant);
  await verifier(essai);
  assert.equal(essai.chargements.length, avant + 1);
  essai.chargements.at(-1)(NOMS);
  await tour();
  assert.equal(fois, 1);
});

test('the names break on a text: none, and the next checks work', async (t) => {
  t.mock.method(console, 'error', () => {});
  let casse = true;
  const essai = banc({
    duProgramme() {
      if (casse) throw new Error('text');
      return [PRITN];
    },
  });
  assert.equal((await verifier(essai)).faute, null);
  casse = false;
  assert.deepEqual((await verifier(essai)).faute, FAUTE_PRITN);
});

test('without the checker, MicroPython alone', async () => {
  const { controle, chercheur, moteur } = banc();
  const reponse = controle.verifier(demande());
  chercheur[0].repondre(null);
  await tour();
  assert.equal(moteur[0].recu[2], null);
  moteur[0].repondre({ faute: FAUTE, enCours: false });
  assert.deepEqual(await reponse, { faute: FAUTE, enCours: false });
});

test('a text that breaks our reading: MicroPython alone, and the next checks work', async () => {
  const { controle, chercheur, moteur } = banc();
  const reponse = controle.verifier(demande());
  chercheur[0].repondre([{ sorte: 'autre' }, null]);
  await tour();
  assert.equal(moteur[0].recu[2], null);
  moteur[0].repondre({ faute: FAUTE, enCours: false });
  assert.equal((await reponse).faute, FAUTE);
});

test('a request replaced gives null, during either engine', async () => {
  const { controle, chercheur, moteur } = banc();
  const une = controle.verifier(demande('a\n'));
  const deux = controle.verifier(demande('b\n'));
  chercheur[0].repondre(null);
  assert.equal(await une, null);
  chercheur[1].repondre([]);
  await tour();
  assert.equal(moteur.length, 1);
  const trois = controle.verifier(demande('c\n'));
  moteur[0].repondre({ faute: null, enCours: false });
  assert.equal(await deux, null);
  chercheur[2].repondre([]);
  await tour();
  moteur[1].repondre(null);
  assert.equal(await trois, null);
});

test('verifierApres waits for the check under way, and starts again when it is replaced', async () => {
  const { controle, chercheur, moteur } = banc();
  const frappe = controle.verifier(demande('a\n'));
  const console_ = controle.verifierApres(demande('console\n'));
  await tour();
  assert.equal(chercheur.length, 1);
  const finir = async (faute) => {
    chercheur.at(-1).repondre([]);
    await tour();
    moteur.at(-1).repondre({ faute, enCours: false });
    await tour();
  };
  await finir(null);
  assert.notEqual(await frappe, null);
  assert.equal(chercheur[1].recu.contenu, 'console\n');
  // A key, meanwhile.
  const autre = controle.verifier(demande('b\n'));
  chercheur[1].repondre([]);
  await finir(null);
  assert.notEqual(await autre, null);
  assert.equal(chercheur[3].recu.contenu, 'console\n');
  await finir(FAUTE);
  assert.equal((await console_).faute, FAUTE);
});

test('the checker gets ready late: those who listen check again; both try again online', () => {
  const { controle, chercheur, moteur, pret } = banc();
  let fois = 0;
  const arreter = controle.ecouterPret(() => (fois += 1));
  pret();
  arreter();
  pret();
  assert.equal(fois, 1);
  controle.reessayer();
  assert.deepEqual([chercheur, moteur], [['reessayer'], ['reessayer']]);
});
