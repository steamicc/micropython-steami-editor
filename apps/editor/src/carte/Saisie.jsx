import { TEXTES } from '../textes/fr.mjs';
import { BoutonCarte } from './BoutonsCarte.jsx';

// The line typed for the board, under the output. Not a terminal: the line is
// edited here, then sent whole. Its text and its history come from above the
// layout (useCarte): hiding the console unmounts this component.
// etat: 'possible', 'carte' (none), 'programme' or 'occupee'.
export function Saisie({
  etat,
  texte,
  onTexte,
  onMonter,
  onDescendre,
  onEnvoyer,
  onCtrlC,
  onCtrlD,
}) {
  const possible = etat === 'possible';

  function surTouche(e) {
    // A key of the REPL is not a shortcut of the layout (Ctrl+B, Ctrl+J), nor
    // of the browser (Ctrl+D, Ctrl+J).
    if (e.ctrlKey || e.metaKey) e.stopPropagation();
    if (e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
      const touche = e.key.toLowerCase();
      if (['b', 'd', 'j'].includes(touche)) e.preventDefault();
      const { selectionStart, selectionEnd } = e.currentTarget;
      if (touche === 'd' && possible) onCtrlD();
      // With a selection, Ctrl+C copies it.
      if (touche === 'c' && possible && selectionStart === selectionEnd) onCtrlC();
      return;
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault(); // the cursor stays at the end
      if (!possible) return;
      if (e.key === 'ArrowUp') onMonter();
      else onDescendre();
    }
  }

  return (
    <form
      className="saisie"
      onSubmit={(e) => {
        e.preventDefault();
        if (possible) onEnvoyer(texte);
      }}
    >
      <span className="saisie-invite" aria-hidden="true">
        &gt;&gt;&gt;
      </span>
      {/* Read-only rather than disabled: the focus and the text stay. */}
      <input
        className="saisie-champ"
        aria-label={TEXTES.saisieEtiquette}
        placeholder={TEXTES.saisieAide[etat]}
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
        inactif={!possible}
        title={TEXTES.saisieCtrlD}
        onClick={onCtrlD}
      >
        Ctrl-D
      </BoutonCarte>
    </form>
  );
}
