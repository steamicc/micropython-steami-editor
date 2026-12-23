// The check of the page (controle.mjs), with its workers and the addresses of their files.
// Apart from client.mjs, which loads after the page: the errors of the output need it too.
import { chargeurNoms } from '../reference/chargeurs.mjs';
import { creerControle } from './controle.mjs';
import { creerMoteurDeVerification } from './moteurDeVerification.mjs';
import { adaptateurPyright } from './pyright/adaptateur.mjs';
import { creerVerificateur } from './verificateur.mjs';

const adresse = (chemin) =>
  new URL(`${import.meta.env.BASE_URL}${chemin}`, window.location.href).href;

async function lireTypes() {
  const reponse = await fetch(adresse('pyright/types.json'));
  if (!reponse.ok) throw new Error(`types.json: HTTP ${reponse.status}`);
  return reponse.json();
}

const creer = () =>
  creerControle({
    chargeurNoms,
    creerChercheur: (options) =>
      creerMoteurDeVerification({
        // The only place that chooses the checker: see CHECKER.md.
        demarrer: adaptateurPyright({
          creerWorker: () => new Worker(adresse('pyright/pyright.worker.js')),
        }),
        lireTypes,
        ...options,
      }),
    moteur: creerVerificateur({
      creerWorker: () =>
        new Worker(new URL('./verification.worker.mjs', import.meta.url), { type: 'module' }),
      base: adresse('simulateur/'),
    }),
  });

// One for the page, never ended: another project makes another editor, which would load the
// engines again, and cut the load of the one before.
let controle = null;
export const leVerificateur = () => (controle ??= creer());
