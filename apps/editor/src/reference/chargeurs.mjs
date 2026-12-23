// The loaders of the page: one for the help on the code, one for the tab, one for the unknown
// names, one api.json.
import {
  creerChargeurAide,
  creerChargeurApi,
  creerChargeurNoms,
  creerChargeurReference,
} from './chargement.mjs';

const lireApi = creerChargeurApi({ base: `${import.meta.env.BASE_URL}reference/` });

export const chargeurAide = creerChargeurAide({ lireApi, importer: () => import('./aide.mjs') });
export const chargeurReference = creerChargeurReference({
  lireApi,
  importer: () => import('./onglet.mjs'),
});
export const chargeurNoms = creerChargeurNoms({
  lireApi,
  importer: () => import('../nomsInconnus/nomsInconnus.mjs'),
});

// See nomDuProgramme() of conseilDuNom.mjs; null when something cannot be loaded.
export const chercherNomDuProgramme = (demande) =>
  Promise.all([import('../nomsInconnus/conseilDuNom.mjs'), lireApi()])
    .then(([{ nomDuProgramme }, lue]) => nomDuProgramme(lue, demande))
    .catch(() => null);
