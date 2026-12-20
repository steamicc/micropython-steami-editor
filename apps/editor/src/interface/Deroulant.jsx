import { useEffect, useRef, useState } from 'react';

// A button of the bar and the box it opens under it: a native popover, which a
// click beside it closes. id: the box, to open it from elsewhere (ouvrirDeroulant).
// bouton: what the button shows, with its other attributes.
export function Deroulant({ id, nom, bouton: { contenu, ...attributs }, children }) {
  const bouton = useRef(null);
  const boite = useRef(null);
  const [ouvert, setOuvert] = useState(false);

  // It does not follow its button.
  useEffect(() => {
    if (!ouvert) return undefined;
    const fermer = () => boite.current.hidePopover();
    window.addEventListener('resize', fermer);
    return () => window.removeEventListener('resize', fermer);
  }, [ouvert]);

  function placer() {
    const b = bouton.current.getBoundingClientRect();
    const large = document.documentElement.clientWidth;
    // Under the right edge of its button, but whole: 320 px wide at most (style.css).
    const droite = Math.max(8, Math.min(large - b.right, large - 8 - 320));
    boite.current.style.right = `${droite}px`;
    boite.current.style.top = `${b.bottom + 4}px`;
  }

  function surTouche(e) {
    // Not ouvert: it comes a little after the box shows.
    if (e.key !== 'Escape' || !boite.current.matches(':popover-open')) return;
    // Prevented: what is open under the box stays (App.jsx).
    e.preventDefault();
    bouton.current.focus();
    boite.current.hidePopover();
  }

  return (
    <>
      <button
        type="button"
        ref={bouton}
        aria-expanded={ouvert}
        popoverTarget={id}
        onKeyDown={surTouche}
        {...attributs}
      >
        {contenu}
      </button>
      <div
        ref={boite}
        id={id}
        popover="auto"
        role="group"
        aria-label={nom}
        tabIndex={-1}
        className="deroulant"
        onBeforeToggle={(e) => {
          if (e.newState === 'open') placer();
        }}
        onToggle={(e) => setOuvert(e.newState === 'open')}
        onKeyDown={surTouche}
      >
        {children}
      </div>
    </>
  );
}

// Opens the box, with the focus in it.
export function ouvrirDeroulant(id) {
  const boite = document.getElementById(id);
  if (!boite) return;
  boite.showPopover();
  (boite.querySelector('button:not(:disabled), a[href]') ?? boite).focus();
}
