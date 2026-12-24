import { TEXTES_SIMULATEUR as TEXTES } from '../textes/simulateur.fr.mjs';

const CIBLES = ['simulateur', 'carte'];

// Where « Essayer » runs the program (cible.mjs). raisons: why this page cannot use one of
// them, { simulateur, carte }, null when it can. A target out of reach still takes the
// focus and the clicks, to say why: onRefuser(reason).
export function ChoixCible({ cible, raisons, onChoisir, onRefuser }) {
  return (
    <div className="choix-cible" role="group" aria-label={TEXTES.cible}>
      {CIBLES.map((c) => (
        <button
          key={c}
          type="button"
          aria-pressed={c === cible}
          aria-disabled={raisons[c] ? 'true' : undefined}
          aria-description={raisons[c] ?? undefined}
          data-bulle={raisons[c] ?? TEXTES.cibles[c].bulle}
          onClick={() => (raisons[c] ? onRefuser(raisons[c]) : onChoisir(c))}
        >
          {TEXTES.cibles[c].nom}
        </button>
      ))}
    </div>
  );
}
