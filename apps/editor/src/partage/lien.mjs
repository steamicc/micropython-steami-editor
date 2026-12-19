// The short link of a shared copy: `<address of the editor>#p=<slug>`. The slug
// stays in the fragment, which a browser never sends to a server.
import { LONGUEUR_SLUG, slugValide } from './chiffrement.mjs';

const PREFIXE = 'p=';
// What a mail client, a chat or a copy by hand may stick after a link: a
// sentence mark, a closing bracket or quote, a space (`%20`), a line break.
const SUITE_PERMISE = /^[\s.,;:!?)\]}>"'’”»/*_…]*$/u;

// Decodes what follows the slug, leniently: a run of %XX that is not valid UTF-8
// (or a stray `%`) is dropped instead of making the whole link fail.
function decoderSuite(texte) {
  return texte
    .replace(/(?:%[0-9A-Fa-f]{2})+/g, (suite) => {
      try {
        return decodeURIComponent(suite);
      } catch {
        return '';
      }
    })
    .replaceAll('%', '');
}

// The slug of an address fragment: { slug }, { incomplet: true } when it is a
// short link whose slug cannot be one (too short, too long, other characters),
// or null when it is not a short link at all. A slug is never percent-encoded:
// only what follows it is decoded.
export function slugDuFragment(hash) {
  const brut = String(hash ?? '').replace(/^#/, '');
  if (!brut.startsWith(PREFIXE)) return null;
  const valeur = brut.slice(PREFIXE.length);
  const debut = valeur.match(/^[A-Za-z0-9]*/)[0];
  if (
    debut.length === LONGUEUR_SLUG &&
    slugValide(debut) &&
    SUITE_PERMISE.test(decoderSuite(valeur.slice(debut.length)))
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
