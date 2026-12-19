import { useEffect, useRef } from 'react';

const ATTENTE_MS = 350;
const MARGE = 6;

// The tooltip of every element with data-bulle: on hover, and as soon as the
// keyboard puts the focus on it (a title attribute only shows on hover). A single
// one, in the top layer: no panel cuts it. Hidden from screen readers, which read
// the name of the button.
export function InfoBulle() {
  const bulle = useRef(null);
  useEffect(() => {
    const el = bulle.current;
    let cible = null;
    let minuterie;
    const cacher = () => {
      clearTimeout(minuterie);
      cible = null;
      if (el.matches(':popover-open')) el.hidePopover();
    };
    const montrer = () => {
      if (!cible?.isConnected) return;
      el.textContent = cible.dataset.bulle;
      el.showPopover();
      const c = cible.getBoundingClientRect();
      const b = el.getBoundingClientRect();
      const large = document.documentElement.clientWidth;
      const gauche = c.left + c.width / 2 - b.width / 2;
      const dessous = c.bottom + MARGE + b.height <= window.innerHeight;
      el.style.left = `${Math.max(4, Math.min(gauche, large - b.width - 4))}px`;
      el.style.top = `${dessous ? c.bottom + MARGE : c.top - b.height - MARGE}px`;
    };
    const surEntree = (e) => {
      const b = e.target.closest?.('[data-bulle]') ?? null;
      if (b === cible) return;
      cacher();
      // A finger acts at once: there is nothing to hover.
      if (!b || e.pointerType === 'touch') return;
      cible = b;
      minuterie = setTimeout(montrer, ATTENTE_MS);
    };
    const surFocus = (e) => {
      if (!e.target.matches?.('[data-bulle]:focus-visible')) return;
      cacher();
      cible = e.target;
      montrer();
    };
    // Not the scrolling of something else, such as the console.
    const surDefilement = (e) => {
      if (cible && e.target.contains(cible)) cacher();
    };
    const surTouche = (e) => {
      if (['Escape', 'Enter', ' '].includes(e.key)) cacher();
    };
    const ecoutes = [
      ['pointerover', surEntree],
      ['focusin', surFocus],
      ['focusout', cacher],
      ['pointerdown', cacher],
      ['scroll', surDefilement],
      ['keydown', surTouche],
    ];
    for (const [type, fn] of ecoutes) document.addEventListener(type, fn, true);
    return () => {
      clearTimeout(minuterie);
      for (const [type, fn] of ecoutes) document.removeEventListener(type, fn, true);
    };
  }, []);
  return <div ref={bulle} popover="manual" className="info-bulle" aria-hidden="true" />;
}
