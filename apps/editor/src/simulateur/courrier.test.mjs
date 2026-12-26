import assert from 'node:assert/strict';
import test from 'node:test';
import { SANS_PAGE, creerCourrier, relayer, relayerModules } from './courrier.mjs';

test('each message of the engine, as the page gets it', () => {
  const recus = [];
  const courrier = creerCourrier((message) => recus.push(message));
  courrier.pret();
  courrier.sortie('a');
  courrier.lien('c1', { type: 'connecter' });
  courrier.clavier(true);
  const valeur = { ligne: 2, passage: 1, textes: ['1'] };
  courrier.echanges({ liste: [], oublies: 0, valeur });
  courrier.serie({ liste: [], oublies: 0 });
  courrier.sortie('b', { liste: [], oublies: 2 });
  courrier.sortie('c', null);
  courrier.serie({ liste: [], oublies: 1, plages: [], ouvert: {} });
  courrier.echangesJacdac({ liste: [], oublies: 0 });
  const fond = { liste: [], oublies: 3 };
  courrier.echangesJacdac({ liste: [], oublies: 0, plages: [], fond });
  courrier.echangesSpi({ liste: [], oublies: 1 });
  courrier.echangesSpi({ liste: [], oublies: 0, plages: [] });
  courrier.echangesSpi({ liste: [], oublies: 0, ouvert: null });
  courrier.fin({ fin: 'erreur', perdu: true });
  assert.deepEqual(recus, [
    { type: 'pret' },
    { type: 'sortie', texte: 'a' },
    { type: 'lien', a: 'c1', message: { type: 'connecter' } },
    { type: 'clavier', attend: true },
    { type: 'echanges', liste: [], oublies: 0, valeur },
    { type: 'serie', liste: [], oublies: 0 },
    { type: 'sortie', texte: 'b', serie: { liste: [], oublies: 2 } },
    { type: 'sortie', texte: 'c' },
    { type: 'serie', liste: [], oublies: 1, plages: [], ouvert: {} },
    { type: 'echangesJacdac', liste: [], oublies: 0 },
    { type: 'echangesJacdac', liste: [], oublies: 0, plages: [], fond },
    { type: 'echangesSpi', liste: [], oublies: 1 },
    { type: 'echangesSpi', liste: [], oublies: 0, plages: [] },
    { type: 'echangesSpi', liste: [], oublies: 0, ouvert: null },
    { type: 'fin', raison: 'erreur', perdu: true },
  ]);
  for (const dire of Object.values(SANS_PAGE)) dire({});
});

test('relayer: the radio to the air, the room to the memory, and nothing for the others', () => {
  const faits = [];
  const memoire = { deposerTout: () => faits.push('place') };
  const air = {
    publier: (etat) => faits.push(['annonce', etat]),
    transmettre: (...recu) => faits.push(['lien', ...recu]),
  };
  const courrier = creerCourrier((message) => {
    relayer(message, { memoire, air });
    relayer(message, { memoire, air: null });
  });
  courrier.annonce(1);
  courrier.lien('c1', 2);
  courrier.place();
  courrier.sortie('a');
  courrier.son();
  courrier.fin({ fin: 'normale', perdu: false });
  assert.deepEqual(faits, [['annonce', 1], ['lien', 'c1', 2], 'place', 'place']);
});

test('the modules of the page: what is said of them, even after a stop', () => {
  const recus = [];
  const externes = { recevoir: (message) => recus.push(message) };
  const memoire = { deposerTout() {} };
  const courrier = creerCourrier((message) => {
    relayer(message, { memoire, air: null, externes });
    relayer(message, { memoire, air: null });
    relayerModules(message, null);
  });
  const dit = {
    ...{ cle: 'ext:1', service: 0, genre: 'registre', code: 2 },
    ...{ octets: Uint8Array.of(1), duProgramme: true },
  };
  courrier.jacdac(dit);
  courrier.place();
  courrier.place('modules');
  courrier.sortie('a');
  assert.deepEqual(recus, [
    { type: 'jacdac', ...dit },
    { type: 'place', quoi: 'modules' },
  ]);
});

test('a stop of the step by step, as the page gets it', () => {
  const recus = [];
  const courrier = creerCourrier((message) => recus.push(message));
  const pause = { ligne: 2, precedente: 1, debut: 3, variables: [['a', '1', true]], total: 1 };
  courrier.pause(pause);
  const bilan = { precedente: 2, debut: 0, variables: [], total: 0 };
  courrier.bilan(bilan);
  assert.deepEqual(recus, [
    { type: 'pause', ...pause },
    { type: 'bilan', ...bilan },
  ]);
});
