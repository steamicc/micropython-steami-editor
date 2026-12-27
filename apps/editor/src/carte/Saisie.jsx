import { useLayoutEffect, useRef } from 'react';
import { indentationApres, reculDeNiveau } from '@steamicc/board-connection/bloc';
import { TEXTES } from '../textes/fr.mjs';
import { BoutonCarte } from './BoutonsCarte.jsx';

// Beyond, the field scrolls.
const LIGNES_MAX = 6;

// The line typed for the board, under the output. Not a terminal: the line is
// edited here, then sent whole. Several lines (pasted, or Shift+Enter) show as
// they are before they leave. Its text and its history come from above the
// layout (useCarte): hiding the console unmounts this component.
// etat: 'possible', 'bloc' (the rest of a block), 'carte' (none), 'programme' or
// 'occupee', or 'entree' (the program that runs reads the line). simulee: for the simulated
// board, whose engine may also be 'absente'.
export function Saisie({
  etat,
  simulee = false,
  texte,
  onTexte,
  onMonter,
  onDescendre,
  onEnvoyer,
  onCtrlC,
  onCtrlD,
}) {
  const possible = ['possible', 'bloc', 'entree'].includes(etat);
  // Ctrl-D also stops a program that runs, then restarts the board.
  const redemarrable = possible || etat === 'programme';
  const aide = { ...TEXTES.saisieAide, ...(simulee && TEXTES.saisieAideSimulateur) };
  const lignes = texte.split('\n').length;
  const champ = useRef(null);
  // ↑ and ↓ put another text in the field: the cursor goes to its end.
  const alaFin = useRef(false);
  useLayoutEffect(() => {
    if (!alaFin.current) return;
    alaFin.current = false;
    champ.current.setSelectionRange(texte.length, texte.length);
  }, [texte]);

  function surTouche(e) {
    // A key of the REPL is not a shortcut of the layout (Ctrl+B, Ctrl+J), nor
    // of the browser (Ctrl+D, Ctrl+J).
    if (e.ctrlKey || e.metaKey) e.stopPropagation();
    if (e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
      const touche = e.key.toLowerCase();
      if (['b', 'd', 'j'].includes(touche)) e.preventDefault();
      const { selectionStart, selectionEnd } = e.currentTarget;
      if (touche === 'd' && redemarrable) onCtrlD();
      // With a selection, Ctrl+C copies it.
      if (touche === 'c' && possible && selectionStart === selectionEnd) onCtrlC();
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (possible) onEnvoyer(texte);
      return;
    }
    if (e.key === 'Enter' && e.shiftKey && possible && !e.nativeEvent.isComposing) {
      e.preventDefault();
      const el = e.currentTarget;
      const avant = el.value.slice(0, el.selectionStart);
      const suite = `\n${indentationApres(avant.slice(avant.lastIndexOf('\n') + 1))}`;
      el.setRangeText(suite, el.selectionStart, el.selectionEnd, 'end');
      onTexte(el.value);
      return;
    }
    if (e.key === 'Backspace' && !e.altKey && !e.metaKey && !e.nativeEvent.isComposing) {
      const el = e.currentTarget;
      const { selectionStart: fin, selectionEnd } = el;
      const recul = reculDeNiveau(el.value.slice(0, fin));
      if (!possible || fin !== selectionEnd || !recul) return;
      e.preventDefault();
      el.setRangeText('', fin - recul, fin, 'end');
      onTexte(el.value);
      return;
    }
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.shiftKey) {
      // Inside several lines, they move the cursor.
      const { selectionStart, selectionEnd } = e.currentTarget;
      const monte = e.key === 'ArrowUp';
      const reste = monte ? texte.slice(0, selectionStart) : texte.slice(selectionEnd);
      if (reste.includes('\n')) return;
      e.preventDefault();
      if (!possible) return;
      alaFin.current = true;
      if (monte) onMonter();
      else onDescendre();
    }
  }

  return (
    <div className="saisie">
      <span className="saisie-invite" aria-hidden="true">
        {{ bloc: '...', entree: '?' }[etat] ?? '>>>'}
      </span>
      {/* Read-only rather than disabled: the focus and the text stay. */}
      <textarea
        ref={champ}
        className="saisie-champ"
        rows={Math.min(lignes, LIGNES_MAX)}
        aria-label={simulee ? TEXTES.saisieEtiquetteSimulateur : TEXTES.saisieEtiquette}
        placeholder={aide[etat]}
        title={etat === 'bloc' ? aide.bloc : undefined}
        spellCheck={false}
        autoComplete="off"
        autoCapitalize="off"
        readOnly={!possible}
        value={texte}
        onChange={(e) => onTexte(e.target.value)}
        onKeyDown={surTouche}
      />
      <BoutonCarte
        className="bouton-discret bouton-petit"
        inactif={!possible}
        title={TEXTES.saisieCtrlC}
        onClick={onCtrlC}
      >
        Ctrl-C
      </BoutonCarte>
      <BoutonCarte
        className="bouton-discret bouton-petit"
        inactif={!redemarrable}
        title={simulee ? TEXTES.saisieCtrlDSimulateur : TEXTES.saisieCtrlD}
        onClick={onCtrlD}
      >
        Ctrl-D
      </BoutonCarte>
    </div>
  );
}
