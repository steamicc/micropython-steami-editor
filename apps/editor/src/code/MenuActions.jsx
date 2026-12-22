import { useEffect, useId, useRef, useState } from 'react';

// Height of an item, and the padding and gap of the menu, in style.css.
const ENTREE = 32;
const MARGES = 14;
// --barre of the presentation mode.
const AGRANDI = 1.5;

const TroisPoints = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
    <circle cx="3" cy="8" r="1.4" />
    <circle cx="8" cy="8" r="1.4" />
    <circle cx="13" cy="8" r="1.4" />
  </svg>
);

// The "…" button of a row, and the menu it opens. actions: [{ cle, libelle, nom,
// agir }], nom being what a screen reader says. inactif: the button does not open,
// and an open menu does not act; like BoutonCarte, the button keeps the focus. classe,
// children: another look and another content of the button.
//
// A native popover: drawn above the page, the scrolling of the panel does not cut
// it, and a click beside it closes it.
export function MenuActions({
  nom,
  actions,
  inactif,
  classe = 'fichier-action fichier-menu-bouton',
  children = <TroisPoints />,
}) {
  const id = useId();
  const bouton = useRef(null);
  const menu = useRef(null);
  const [ouvert, setOuvert] = useState(false);

  // The menu does not follow its row: it closes when the row moves. Not when
  // something else scrolls, such as the console.
  useEffect(() => {
    if (!ouvert) return undefined;
    const fermerSi = (e) => {
      if (e.type === 'resize' || e.target.contains(bouton.current)) menu.current.hidePopover();
    };
    window.addEventListener('scroll', fermerSi, true);
    window.addEventListener('resize', fermerSi);
    return () => {
      window.removeEventListener('scroll', fermerSi, true);
      window.removeEventListener('resize', fermerSi);
    };
  }, [ouvert]);

  function placer() {
    const b = bouton.current.getBoundingClientRect();
    const { style } = menu.current;
    const entree = 'presentation' in document.documentElement.dataset ? ENTREE * AGRANDI : ENTREE;
    const enHaut = window.innerHeight - b.bottom < actions.length * entree + MARGES;
    style.right = `${document.documentElement.clientWidth - b.right}px`;
    style.top = enHaut ? 'auto' : `${b.bottom + 2}px`;
    style.bottom = enHaut ? `${window.innerHeight - b.top + 2}px` : 'auto';
  }

  // The focus goes back to the button first: a dialog that opens next gives it back there.
  function fermer() {
    bouton.current.focus();
    menu.current.hidePopover();
  }

  function surTouche(e) {
    const entrees = [...menu.current.querySelectorAll('[role="menuitem"]')];
    const i = entrees.indexOf(document.activeElement);
    const vers = {
      ArrowDown: (i + 1) % entrees.length,
      ArrowUp: i <= 0 ? entrees.length - 1 : i - 1,
      Home: 0,
      End: entrees.length - 1,
    }[e.key];
    if (vers !== undefined) {
      e.preventDefault();
      entrees[vers].focus();
    } else if (e.key === 'Escape') {
      // Prevented: the panel open over the code stays (App.jsx).
      e.preventDefault();
      fermer();
    } else if (e.key === 'Tab') fermer(); // then goes on from the button
  }

  return (
    <>
      <button
        type="button"
        ref={bouton}
        className={classe}
        aria-label={nom}
        aria-haspopup="menu"
        aria-expanded={ouvert}
        aria-disabled={inactif ? 'true' : undefined}
        popoverTarget={inactif ? undefined : id}
      >
        {children}
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        role="menu"
        aria-label={nom}
        className="fichier-menu"
        onBeforeToggle={(e) => {
          if (e.newState === 'open') placer();
        }}
        onToggle={(e) => {
          setOuvert(e.newState === 'open');
          if (e.newState === 'open') menu.current.querySelector('[role="menuitem"]').focus();
        }}
        onKeyDown={surTouche}
      >
        {actions.map(({ cle, libelle, nom: nomAction, agir }) => (
          <button
            key={cle}
            type="button"
            role="menuitem"
            tabIndex={-1}
            className="fichier-menu-entree"
            aria-label={nomAction}
            aria-disabled={inactif ? 'true' : undefined}
            onClick={() => {
              if (inactif) return;
              fermer();
              agir();
            }}
          >
            {libelle}
          </button>
        ))}
      </div>
    </>
  );
}
