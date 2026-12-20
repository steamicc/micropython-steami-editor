// For the tests: the REPL of repl.mjs on a board that takes bytes one by one.
import { creerRepl } from '@steamicc/board-connection/repl';

const CTRL_A = 1;
const CTRL_B = 2;
const CTRL_D = 4;
const CTRL_E = 5;
const REFUS_RAW_PASTE = [0x52, 0];

// recevoir(octet, code): the board takes a byte; code: the command that this byte runs,
// otherwise undefined. What it prints goes to emettre(octets).
// Raw paste is refused here, as an older firmware does.
// Returns { commandes, brancher, emettre }: commandes, the code of every command that was
// run; brancher({ couperAvant, ...options }), a connection to the board (couperAvant: the
// board is unplugged when the command of this rank, from 0, is about to run).
export function creerPont(recevoir) {
  let sortie = [];
  const emettre = (octets) => sortie.push(...octets);
  const commandes = [];
  let ligne = [];
  let brut = false;

  function traiter(octet) {
    if (ligne[0] === CTRL_E || (brut && ligne.length === 0 && octet === CTRL_E)) {
      ligne.push(octet);
      if (ligne.length < 3) return;
      ligne = [];
      emettre(REFUS_RAW_PASTE);
      return;
    }
    if (octet === CTRL_A) brut = true;
    else if (octet === CTRL_B) brut = false;
    let code;
    if (brut && octet === CTRL_D) {
      code = new TextDecoder().decode(Uint8Array.from(ligne));
      commandes.push(code);
    }
    if (octet < CTRL_E) ligne = [];
    else if (brut) ligne.push(octet);
    recevoir(octet, code);
  }

  function brancher({ couperAvant = Infinity, ...options } = {}) {
    const ecouteurs = new Set();
    const debut = commandes.length;
    let branchee = true;
    return creerRepl({
      ecouter(fn) {
        ecouteurs.add(fn);
        return () => ecouteurs.delete(fn);
      },
      async ecrire(octets) {
        for (const octet of octets) {
          const lance = brut && octet === CTRL_D;
          if (lance && commandes.length - debut === couperAvant) branchee = false;
          if (!branchee) throw new Error('unplugged');
          traiter(octet);
        }
        if (!sortie.length) return;
        const recu = Uint8Array.from(sortie);
        sortie = [];
        setImmediate(() => {
          for (const fn of [...ecouteurs]) fn(recu);
        });
      },
      attendre: () => new Promise((resoudre) => setImmediate(resoudre)),
      ...options,
    });
  }

  return { commandes, brancher, emettre };
}
