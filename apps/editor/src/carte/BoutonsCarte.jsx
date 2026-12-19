import { Icone } from '../interface/Icone.jsx';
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

// absent: text that says why the board is out of reach, null when it is not.
export function BoutonEssayer({ absent, inactif, onClick, className, children }) {
  return (
    <BoutonCarte
      className={className}
      absent={Boolean(absent)}
      inactif={inactif}
      title={absent ?? TEXTES.essayerTitre}
      onClick={onClick}
    >
      {children}
    </BoutonCarte>
  );
}

// seul: in the bar, the icon alone.
export function BoutonArreter({ absent, inactif, onClick, seul = false }) {
  return (
    <BoutonCarte
      className={seul ? 'bouton-ico bouton-arreter' : 'bouton-bordure bouton-icone'}
      absent={Boolean(absent)}
      inactif={inactif}
      title={absent ?? undefined}
      aria-label={TEXTES.arreter}
      data-bulle={seul && !absent ? TEXTES.arreterTitre : undefined}
      onClick={onClick}
    >
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
        <rect x="1" y="1" width="10" height="10" rx="1.5" fill="currentColor" />
      </svg>
      {!seul && TEXTES.arreter}
    </BoutonCarte>
  );
}

// Essayer, Arrêter and Envoyer, in the bar.
export function BoutonsCarte({ absent, boutons, onEssayer, onArreter, onEnvoyer }) {
  return (
    <div className="actions-carte" role="group" aria-label={TEXTES.actionsCarte}>
      <BoutonEssayer
        className="bouton-principal bouton-icone"
        absent={absent}
        inactif={!boutons.essayer}
        onClick={onEssayer}
      >
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
          <path d="M3 2l9 5-9 5z" fill="currentColor" />
        </svg>
        {TEXTES.essayer}
      </BoutonEssayer>
      <BoutonArreter absent={absent} inactif={!boutons.arreter} onClick={onArreter} seul />
      <BoutonCarte
        className="bouton-discret bouton-icone bouton-envoyer"
        absent={Boolean(absent)}
        inactif={!boutons.envoyer}
        aria-label={TEXTES.envoyer}
        title={absent ?? undefined}
        data-bulle={absent ? undefined : TEXTES.envoyerTitre}
        onClick={onEnvoyer}
      >
        <Icone nom="envoyer" />
        {/* Not in a narrow window (style.css). */}
        <span>{TEXTES.envoyerBref}</span>
      </BoutonCarte>
    </div>
  );
}
