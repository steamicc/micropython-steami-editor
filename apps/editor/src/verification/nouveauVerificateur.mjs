// The checker of verificateur.mjs, with its worker and the address of its engine. Apart from
// client.mjs, which loads after the page: the errors of the output need it too.
import { creerVerificateur } from './verificateur.mjs';

const creerWorker = () =>
  new Worker(new URL('./verification.worker.mjs', import.meta.url), { type: 'module' });

export const nouveauVerificateur = () =>
  creerVerificateur({
    creerWorker,
    base: new URL(`${import.meta.env.BASE_URL}simulateur/`, window.location.href).href,
  });
