// Prints the version of the next image, AAAA.MM.N, from the tags already published
// (standard input, one per line), for .github/workflows/image-partage.yml:
//   node apps/partage/scripts/version-image.mjs 2026.12 < tags
import { realpathSync } from 'node:fs';
import { text } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';

// N is one more than the highest of the month, so that a hole left below it by an
// erased version is never filled. Only holes are protected: if the highest version
// itself is erased, its number is given again.
export function prochaineVersion(mois, etiquettes) {
  if (!/^\d{4}\.\d{2}$/.test(mois)) throw new Error('mois AAAA.MM attendu');
  const numeros = etiquettes
    .filter((etiquette) => etiquette.startsWith(`${mois}.`))
    .map((etiquette) => etiquette.slice(mois.length + 1))
    .filter((numero) => /^\d+$/.test(numero))
    .map(Number);
  return `${mois}.${Math.max(0, ...numeros) + 1}`;
}

async function principal() {
  const etiquettes = (await text(process.stdin)).split('\n').map((ligne) => ligne.trim());
  console.log(prochaineVersion(process.argv[2], etiquettes));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  principal().catch((erreur) => {
    console.error(`version-image : ${erreur.message}`);
    process.exit(1);
  });
}
