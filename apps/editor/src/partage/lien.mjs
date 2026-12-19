// The short link of a shared copy: `<address of the editor>#p=<slug>`. The slug
// stays in the fragment, which a browser never sends to a server.
import { LONGUEUR_SLUG, slugValide } from './chiffrement.mjs';

const PREFIXE = 'p=';
// What a mail client, a chat or a copy by hand may stick after a link: a
// sentence mark, a closing bracket or quote, a space (`%20`), a line break.
const SUITE_PERMISE = /^[\s.,;:!?)\]}>"'’”»]*$/u;

// The slug of an address fragment: { slug }, { incomplet: true } when it is a
// short link whose slug cannot be one (too short, too long, other characters),
// or null when it is not a short link at all.
export function slugDuFragment(hash) {
  const brut = String(hash ?? '').replace(/^#/, '');
  if (!brut.startsWith(PREFIXE)) return null;
  let valeur = brut.slice(PREFIXE.length);
  try {
    valeur = decodeURIComponent(valeur);
  } catch {
    // A stray `%`: keep the text as it is, it will not look like a slug.
  }
  const debut = valeur.match(/^[A-Za-z0-9]*/)[0];
  if (
    debut.length === LONGUEUR_SLUG &&
    slugValide(debut) &&
    SUITE_PERMISE.test(valeur.slice(debut.length))
  ) {
    return { slug: debut };
  }
  return { incomplet: true };
}

// The link to give for a slug, from the location of the editor (without its
// query: `?exemple=` is not part of a copy).
export function adresseDeCopie(slug, location = globalThis.location) {
  const origine = location.origin ?? `${location.protocol}//${location.host}`;
  return `${origine}${location.pathname}#${PREFIXE}${slug}`;
}
