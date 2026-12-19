// The loaders of the page: one for the help on the code, one for the tab, one api.json.
import { creerChargeurAide, creerChargeurApi, creerChargeurReference } from './chargement.mjs';

const lireApi = creerChargeurApi({ base: `${import.meta.env.BASE_URL}reference/` });

export const chargeurAide = creerChargeurAide({ lireApi, importer: () => import('./aide.mjs') });
export const chargeurReference = creerChargeurReference({
  lireApi,
  importer: () => import('./onglet.mjs'),
});
