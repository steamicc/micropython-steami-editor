// Loads the reference apart from the page: the editor is usable before, and without it
// when it fails. The help on the code and the « Référence » tab share api.json.
//
// creerChargeurApi({ base, recuperer }) -> () -> the file, parsed: one request, kept; a
//   failure is not kept. base: the address of its folder, final slash included.
// creerChargeurAide(...).charger() -> what creerAide(api) of aide.mjs gives, the function
//   (nom, fichiers, figee, voir) -> extensions, or null when it could not be loaded: the next
//   call tries again, unless aide.mjs itself did not come (a browser keeps the failure of
//   an import until the page is reloaded). Simultaneous calls share one request. importer
//   gives the module aide.mjs.
// creerChargeurReference(...).charger() -> { ...onglet.mjs, api }, for the tab; throws an
//   ErreurReference. importer gives the module onglet.mjs.
// creerChargeurNoms({ lireApi, importer }) -> { deja(), charger() }, for the unknown names: what
//   creerNomsInconnus(api) gives. deja(): null until it is there; charger(): its promise, or
//   null after a failure, and the next call tries again. importer gives nomsInconnus.mjs.
import { TEXTES } from '../textes/fr.mjs';

export function creerChargeurApi({ base, recuperer = (...a) => globalThis.fetch(...a) }) {
  let promesse = null;
  async function lire() {
    // The browser checks with the server what it kept, as for the examples.
    const reponse = await recuperer(`${base}api.json`, { cache: 'no-cache' });
    if (!reponse.ok) throw new Error(`api.json: ${reponse.status}`);
    return reponse.json();
  }
  const charger = () => {
    promesse ??= lire().catch((erreur) => {
      promesse = null;
      throw erreur;
    });
    return promesse;
  };
  // What came is not the file expected: another one may come next time.
  charger.oublier = () => {
    promesse = null;
  };
  return charger;
}

function verifier(module, api, lireApi) {
  if (module.apiValide(api)) return;
  lireApi.oublier();
  throw new Error('api.json: not the expected shape');
}

export function creerChargeurAide({
  base,
  recuperer,
  lireApi = creerChargeurApi({ base, recuperer }),
  importer,
  avertir = console.warn,
}) {
  let promesse = null;
  let averti = false;
  let perdu = false;

  async function lire() {
    const module = await importer().catch((erreur) => {
      perdu = true;
      throw erreur;
    });
    const api = await lireApi();
    verifier(module, api, lireApi);
    return module.creerAide(api);
  }

  return {
    charger() {
      promesse ??= lire().catch((erreur) => {
        if (!perdu) promesse = null;
        if (!averti) avertir('No help on the code:', erreur);
        averti = true;
        return null;
      });
      return promesse;
    },
  };
}

export function creerChargeurNoms({ lireApi, importer }) {
  let promesse = null;
  let noms = null;

  async function lire() {
    const module = await importer();
    const api = await lireApi();
    verifier(module, api, lireApi);
    noms = module.creerNomsInconnus(api);
    return noms;
  }

  return {
    deja: () => noms,
    charger() {
      promesse ??= lire().catch(() => {
        promesse = null;
        return null;
      });
      return promesse;
    },
  };
}

export class ErreurReference extends Error {
  // recharger: the page must be reloaded, asking again would give the same answer.
  constructor(recharger) {
    super(recharger ? TEXTES.referenceMisAJour : TEXTES.referenceReseau);
    this.name = 'ErreurReference';
    this.recharger = recharger;
  }
}

export function creerChargeurReference({ lireApi, importer }) {
  return {
    async charger() {
      const module = await importer().catch(() => {
        throw new ErreurReference(true);
      });
      const api = await lireApi().catch(() => {
        throw new ErreurReference(false);
      });
      try {
        verifier(module, api, lireApi);
      } catch {
        // JSON, but for another version of the page.
        throw new ErreurReference(true);
      }
      return { ...module, api };
    },
  };
}
