import { useEffect, useId, useRef, useState } from 'react';

// Height of an item, and the padding and gap of the menu, in style.css.
const ENTREE = 32;
const ENTREE_TACTILE = 44;
const MARGES = 14;
// Kept between the menu and the edge of the window.
const BORD = 4;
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
// agir }], nom being what a screen reader says; trait: a line above it; retirer { nom, contenu,
// agir }: a second action at the end of its row. { cle, titre }: a title between them. inactif: the button does not open,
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
    const base = window.matchMedia('(pointer: coarse)').matches ? ENTREE_TACTILE : ENTREE;
    const entree = 'presentation' in document.documentElement.dataset ? base * AGRANDI : base;
    const enHaut = window.innerHeight - b.bottom < actions.length * entree + MARGES;
    style.right = `${document.documentElement.clientWidth - b.right}px`;
    style.top = enHaut ? 'auto' : `${b.bottom + 2}px`;
    style.bottom = enHaut ? `${window.innerHeight - b.top + 2}px` : 'auto';
  }

  // A wide menu, on the left of a narrow window: its size is known once it is open.
  function garderEnVue() {
    const { left } = menu.current.getBoundingClientRect();
    if (left >= BORD) return;
    const { style } = menu.current;
    style.right = `${Math.max(BORD, parseFloat(style.right) - (BORD - left))}px`;
  }

  // An item that comes, or grows, in the open menu makes it wider.
  useEffect(() => {
    if (!ouvert) return undefined;
    const taille = new ResizeObserver(garderEnVue);
    taille.observe(menu.current);
    return () => taille.disconnect();
  }, [ouvert]);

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

  const entree = ({ libelle, nom: nomAction, agir }, classeEntree, cle) => (
    <button
      key={cle}
      type="button"
      role="menuitem"
      tabIndex={-1}
      className={classeEntree}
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
  );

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
          if (e.newState !== 'open') return;
          garderEnVue();
          menu.current.querySelector('[role="menuitem"]').focus();
        }}
        onKeyDown={surTouche}
      >
        {actions.map(({ cle, titre, trait, retirer, ...action }) => {
          if (titre) {
            return (
              <p key={cle} role="presentation" className="fichier-menu-titre">
                {titre}
              </p>
            );
          }
          if (!retirer)
            return entree(action, `fichier-menu-entree${trait ? ' avec-trait' : ''}`, cle);
          return (
            <div key={cle} role="presentation" className="fichier-menu-rang">
              {entree(action, 'fichier-menu-entree')}
              {entree(
                { ...retirer, libelle: retirer.contenu },
                'fichier-menu-entree entree-retirer',
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
