import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FERMEE, creerSimulations } from './deroulement.mjs';

// La page, avec un isolation.mjs factice : `isolement` est ce que rend etatIsolation(), `pret` ce
// que rend preparer(), `attente` la durée de recharger(), qui ne rend la main que s'il a échoué.
function creer({ isolement = 'a-preparer', pret = 'prete', attente = 0, marque = null } = {}) {
  const appels = [];
  const libres = [];
  let heure = 0;
  const simulations = creerSimulations({
    maintenant: () => heure,
    isolation: {
      etatIsolation: () => isolement,
      preparer: () => {
        appels.push('preparer');
        return new Promise((resolve) => libres.push(() => resolve(pret)));
      },
      recharger: async (options) => {
        appels.push(['recharger', options]);
        heure += attente;
        return false;
      },
      reprendre: ({ demo }) => (marque?.demo === demo ? marque : null),
    },
  });
  const vus = [];
  simulations.abonner(() => vus.push(simulations.etat));
  return { simulations, appels, vus, liberer: () => libres.shift()() };
}
const demande = (id = 'a', blocage = () => null) => ({ id, blocage, haut: () => 123 });
const resume = ({ id, phase, probleme }) => [id, phase, probleme].filter((x) => x !== undefined);

test('page isolée : la démo s’ouvre aussitôt, et ferme celle qui était ouverte', async () => {
  const { simulations, appels, vus } = creer({ isolement: 'isolee' });
  await simulations.demander(demande('a'));
  await simulations.demander(demande('b'));
  assert.deepEqual(vus.map(resume), [
    ['a', 'ouverte'],
    ['b', 'ouverte'],
  ]);
  assert.deepEqual(appels, []);
  simulations.fermer('a'); // le bloc a disparu : ce n'est plus lui
  assert.equal(simulations.etat.id, 'b');
  simulations.fermer('b');
  assert.equal(simulations.etat, FERMEE);
});

test('premier clic : préparation, puis rechargement avec la position de la barre', async () => {
  const { simulations, appels, vus, liberer } = creer({ attente: 20000 });
  const fin = simulations.demander(demande());
  assert.deepEqual(resume(simulations.etat), ['a', 'preparation']);
  await simulations.demander(demande()); // second clic, sans effet
  liberer();
  await fin;
  assert.deepEqual(appels, ['preparer', ['recharger', { demo: 'a', haut: 123 }]]);
  // Le rechargement n'a pas eu lieu : le dire, avec Réessayer.
  assert.deepEqual(vus.map(resume).at(-1), ['a', 'probleme', 'chargement']);
});

test('refus du navigateur : dit, sans recharger', async () => {
  const refus = creer({ isolement: 'refusee' });
  await refus.simulations.demander(demande());
  assert.deepEqual(resume(refus.simulations.etat), ['a', 'probleme', 'refusee']);
  assert.deepEqual(refus.appels, []);

  const cadre = creer({ isolement: 'cadre' });
  await cadre.simulations.demander(demande());
  assert.deepEqual(resume(cadre.simulations.etat), ['a', 'probleme', 'cadre']);
  assert.deepEqual(cadre.appels, []);

  const muet = creer({ pret: 'refusee' });
  const fin = muet.simulations.demander(demande());
  muet.liberer();
  await fin;
  assert.deepEqual(muet.appels, ['preparer']);
  assert.deepEqual(resume(muet.simulations.etat), ['a', 'probleme', 'refusee']);

  // Seulement lent : Réessayer, au lieu d'accuser le navigateur.
  const lent = creer({ pret: 'chargement' });
  const finLent = lent.simulations.demander(demande());
  lent.liberer();
  await finLent;
  assert.deepEqual(lent.appels, ['preparer']);
  assert.deepEqual(resume(lent.simulations.etat), ['a', 'probleme', 'chargement']);

  // recharger() rend la main aussitôt : la place dans la page ne se garde pas.
  const oublieux = creer({ attente: 0 });
  const fin2 = oublieux.simulations.demander(demande());
  oublieux.liberer();
  await fin2;
  assert.deepEqual(resume(oublieux.simulations.etat), ['a', 'probleme', 'refusee']);
});

test('carte connectée ou occupée : rien ne se prépare', async () => {
  const { simulations, appels, vus } = creer();
  await simulations.demander(demande('a', () => 'occupee'));
  assert.deepEqual(vus, []);
  await simulations.demander(demande('a', () => 'carte'));
  assert.deepEqual(resume(simulations.etat), ['a', 'probleme', 'carte']);
  assert.deepEqual(appels, []);
});

test('carte connectée ou occupée pendant la préparation : pas de rechargement', async () => {
  for (const [blocage, attendu] of [
    ['carte', ['a', 'probleme', 'carte']],
    ['occupee', []],
  ]) {
    const { simulations, appels, liberer } = creer();
    let retenu = null;
    const fin = simulations.demander(demande('a', () => retenu));
    retenu = blocage;
    liberer();
    await fin;
    assert.deepEqual(appels, ['preparer'], blocage);
    assert.deepEqual(resume(simulations.etat), attendu, blocage);
  }
});

test('fermée ou remplacée pendant la préparation : pas de rechargement', async () => {
  const { simulations, appels, liberer } = creer();
  const fin = simulations.demander(demande('a'));
  simulations.fermer(); // « Essayer sur la carte »
  liberer();
  await fin;
  assert.equal(simulations.etat, FERMEE);
  assert.deepEqual(appels, ['preparer']);
});

test('au retour : rouverte à sa place, ou refusée, jamais rechargée', () => {
  const ok = creer({ marque: { demo: 'a', haut: 42, isolee: true } });
  ok.simulations.arriver('b');
  assert.equal(ok.simulations.etat, FERMEE);
  ok.simulations.arriver('a');
  assert.deepEqual(ok.simulations.etat, { id: 'a', phase: 'ouverte', haut: 42 });

  const non = creer({ marque: { demo: 'a', haut: 42, isolee: false } });
  non.simulations.arriver('a');
  assert.deepEqual(resume(non.simulations.etat), ['a', 'probleme', 'refusee']);
  assert.deepEqual(non.appels, []);
});

test('échec dit par la page de démo, puis Réessayer : la page du site se recharge', async () => {
  const { simulations, appels, liberer } = creer({ isolement: 'isolee', attente: 20000 });
  await simulations.demander(demande());
  simulations.echouer('b', 'chargement'); // message en retard d'une démo fermée
  assert.equal(simulations.etat.phase, 'ouverte');
  simulations.echouer('a', 'contrat');
  assert.deepEqual(resume(simulations.etat), ['a', 'probleme', 'chargement']);
  const fin = simulations.reessayer(demande());
  liberer();
  await fin;
  assert.deepEqual(appels.at(-1), ['recharger', { demo: 'a', haut: 123 }]);

  await simulations.demander(demande());
  simulations.echouer('a', 'isolation');
  assert.deepEqual(resume(simulations.etat), ['a', 'probleme', 'refusee']);
});

test('Réessayer ne recharge pas si une carte vient d’être connectée', async () => {
  const { simulations, appels } = creer({ isolement: 'isolee' });
  await simulations.demander(demande());
  simulations.echouer('a', 'chargement');
  await simulations.reessayer(demande('a', () => 'carte'));
  assert.deepEqual(resume(simulations.etat), ['a', 'probleme', 'carte']);
  assert.deepEqual(appels, []);
});
