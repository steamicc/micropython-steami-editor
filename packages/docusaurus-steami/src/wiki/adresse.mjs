// Les pages d'aide sont sur le wiki STeaMi : lien interne là-bas, adresse complète ailleurs.
export const WIKI = 'https://wiki.steami.cc';

/** chemin : '/docs/…' ; site : `url` de la configuration de Docusaurus. */
export function adresseWiki(chemin, site) {
  return site === WIKI ? chemin : WIKI + chemin;
}
