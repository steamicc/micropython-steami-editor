// For the tests: the REPL of repl.mjs on the simulated /flash (flash-simulee.mjs), with
// the same interface as the real MicroPython of replReel.mjs. It only knows the commands
// of /flash.
import { createHash } from 'node:crypto';
import { creerFlash } from '../../../../packages/board-connection/essais/flash-simulee.mjs';
import { creerPont } from './pont.mjs';

const encodeur = new TextEncoder();

// fichiers: { path from /flash: text or bytes }.
export function ouvrirCarteSimulee({ fichiers = {}, dossiers } = {}) {
  let place = Infinity;
  const flash = creerFlash({
    fichiers,
    dossiers,
    place: () => place,
    sha256: (octets) => createHash('sha256').update(octets).digest('hex'),
  });
  const pont = creerPont((octet, code) => {
    const ecrire = (texte) => pont.emettre(encodeur.encode(texte));
    if (octet === 1) ecrire('raw REPL; CTRL-B to exit\r\n>');
    else if (octet === 2) ecrire('\r\n>>> ');
    else if (code !== undefined) {
      const resultat = flash.commande(code);
      if (!resultat) throw new Error(`unexpected code: ${code}`);
      ecrire(`OK${resultat.sortie}\x04${resultat.erreur}\x04>`);
    }
  });
  return {
    flash,
    commandes: pont.commandes,
    brancher: pont.brancher,
    contenu: () =>
      Object.fromEntries([...[...flash.dossiers].map((nom) => [nom, null]), ...flash.fichiers]),
    remplir(erreur = 28) {
      const occupe = [...flash.fichiers.values()].reduce((n, o) => n + o.length, 0);
      place = erreur === 28 ? occupe + 10 : Infinity;
      flash.refus = erreur === 13 ? 13 : 0;
    },
  };
}
