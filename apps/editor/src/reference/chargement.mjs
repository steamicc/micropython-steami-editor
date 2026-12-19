// Loads the help on the API apart from the page: the editor is usable before, and
// without it when it fails.
//
// creerChargeurAide(...).charger() -> what creerAide(api) of aide.mjs gives, the function
//   (fichiers, figee) -> extensions, or null when it could not be loaded: the next call
//   tries again, unless aide.mjs itself did not come (a browser keeps the failure of an
//   import until the page is reloaded). Simultaneous calls share one request. importer
//   gives the module aide.mjs; base is the address of the folder of api.json, final slash
//   included.
export function creerChargeurAide({
  base,
  importer,
  recuperer = (...a) => globalThis.fetch(...a),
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
    // The browser checks with the server what it kept, as for the examples.
    const reponse = await recuperer(`${base}api.json`, { cache: 'no-cache' });
    if (!reponse.ok) throw new Error(`api.json: ${reponse.status}`);
    const api = await reponse.json();
    if (!module.apiValide(api)) throw new Error('api.json: not the expected shape');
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
