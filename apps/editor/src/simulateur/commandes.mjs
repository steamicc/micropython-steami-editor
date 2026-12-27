// The lines typed in the console for the simulated board: shown as its prompt shows them,
// and gathered when they make a block, as the REPL of MicroPython does.
import { commenceUnBloc, indentationApres } from '@steamicc/board-connection/bloc';
import { nettoyer } from '../carte/texteTape.mjs';

// ecrire(texte): to the console. lancer(texte, mode): runs it (commander() of moteur.mjs).
export function creerCommandes({ ecrire, lancer }) {
  let bloc = null; // the lines of a block being typed
  let proposition = null;

  function retenir(ligne) {
    bloc.push(ligne);
    proposition = Object.freeze({ texte: indentationApres(ligne) });
  }

  function abandonner() {
    bloc = null;
    proposition = null;
  }

  return {
    // The indentation of the next line of the block, { texte }: another object for each
    // line; null without a block.
    get proposition() {
      return proposition;
    },
    abandonner,
    // vue: the proposition that was in the field; without the one of now, the line was typed
    // before it came.
    envoyer(saisi, vue) {
      const texte = nettoyer(saisi)
        .replace(/\n\s*$/, '')
        .replaceAll('\t', '    ');
      const lignes = texte.split('\n');
      if (!bloc) {
        ecrire(`>>> ${lignes.join('\n... ')}\n`);
        if (lignes.length > 1) lancer(texte, 'exec');
        else if (commenceUnBloc(texte)) {
          bloc = [];
          retenir(texte);
        } else if (texte.trim()) lancer(texte, 'single');
        return;
      }
      if (lignes.length === 1 && !texte.trim()) {
        const entier = `${bloc.join('\n')}\n`;
        abandonner();
        ecrire('... \n');
        lancer(entier, 'single');
        return;
      }
      if (vue !== proposition && !/^\s/.test(texte)) lignes[0] = proposition.texte + lignes[0];
      for (const ligne of lignes) {
        ecrire(`... ${ligne}\n`);
        retenir(ligne);
      }
    },
  };
}
