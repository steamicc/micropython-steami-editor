import { TEXTES } from '../textes/fr.mjs';

// A board button. While the board is busy it only stops answering
// (aria-disabled): a real `disabled` would drop the focus on <body>, outside
// the container that listens to the shortcuts.
export function BoutonCarte({ inactif, absent, onClick, className, children, ...reste }) {
  return (
    <button
      type="button"
      className={`bouton ${className}`}
      disabled={absent}
      aria-disabled={inactif || absent ? 'true' : undefined}
      onClick={() => {
        if (!inactif) onClick();
      }}
      {...reste}
    >
      {children}
    </button>
  );
}

// Essayer, Arrêter and Envoyer, above the code. absent: text that says why the
// board is out of reach, null when it is not.
export function BoutonsCarte({ absent, boutons, onEssayer, onArreter, onEnvoyer }) {
  const titre = (texte) => absent ?? texte;
  return (
    <div className="actions-carte" role="group" aria-label={TEXTES.actionsCarte}>
      <BoutonCarte
        className="bouton-principal bouton-icone"
        absent={Boolean(absent)}
        inactif={!boutons.essayer}
        title={titre(TEXTES.essayerTitre)}
        onClick={onEssayer}
      >
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
          <path d="M3 2l9 5-9 5z" fill="currentColor" />
        </svg>
        {TEXTES.essayer}
      </BoutonCarte>
      <BoutonCarte
        className="bouton-bordure bouton-icone"
        absent={Boolean(absent)}
        inactif={!boutons.arreter}
        title={titre(undefined)}
        onClick={onArreter}
      >
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <rect x="1" y="1" width="10" height="10" rx="1.5" fill="currentColor" />
        </svg>
        {TEXTES.arreter}
      </BoutonCarte>
      <BoutonCarte
        className="bouton-bordure"
        absent={Boolean(absent)}
        inactif={!boutons.envoyer}
        title={titre(TEXTES.envoyerTitre)}
        onClick={onEnvoyer}
      >
        {TEXTES.envoyer}
      </BoutonCarte>
    </div>
  );
}
