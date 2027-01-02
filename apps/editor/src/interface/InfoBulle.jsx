import { useEffect, useRef } from 'react';

const ATTENTE_MS = 350;
const FERMETURE_MS = 150;
const MARGE = 6;

// The tooltip of every element with data-bulle: on hover, and as soon as the
// keyboard puts the focus on it (a title attribute only shows on hover). A single
// one, in the top layer: no panel cuts it. Hidden from screen readers, which read
// the name of the button. Hoverable (WCAG 1.4.13): moving the pointer onto the
// tooltip keeps it open until the pointer leaves both trigger and tooltip.
export function InfoBulle() {
  const bulle = useRef(null);
  useEffect(() => {
    const el = bulle.current;
    let cible = null;
    let parClavier = false;
    let minuterie;
    let fermeture;
    const annulerFermeture = () => {
      clearTimeout(fermeture);
      fermeture = undefined;
    };
    const cacher = () => {
      clearTimeout(minuterie);
      annulerFermeture();
      cible = null;
      parClavier = false;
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
    const planifierFermeture = () => {
      clearTimeout(minuterie);
      if (parClavier) return;
      if (!el.matches(':popover-open')) {
        cible = null;
        return;
      }
      if (fermeture) return;
      fermeture = setTimeout(cacher, FERMETURE_MS);
    };
    const surEntree = (e) => {
      // Moving onto the tooltip itself keeps it open while reading.
      if (el.contains(e.target)) {
        annulerFermeture();
        return;
      }
      const b = e.target.closest?.('[data-bulle]') ?? null;
      if (b && b === cible) {
        annulerFermeture();
        return;
      }
      if (!b) {
        planifierFermeture();
        return;
      }
      cacher();
      // A finger acts at once: there is nothing to hover.
      if (e.pointerType === 'touch') return;
      cible = b;
      parClavier = false;
      minuterie = setTimeout(montrer, ATTENTE_MS);
    };
    const surFocus = (e) => {
      if (!e.target.matches?.('[data-bulle]:focus-visible')) return;
      cacher();
      cible = e.target;
      parClavier = true;
      montrer();
    };
    // Not the scrolling of something else, such as the console.
    const surDefilement = (e) => {
      if (cible && e.target.contains(cible)) cacher();
    };
    const surTouche = (e) => {
      if (['Escape', 'Enter', ' '].includes(e.key)) cacher();
    };
    const surAppui = (e) => {
      if (!el.contains(e.target)) cacher();
    };
    const surSortiePage = () => planifierFermeture();
    const ecoutes = [
      ['pointerover', surEntree],
      ['focusin', surFocus],
      ['focusout', cacher],
      ['pointerdown', surAppui],
      ['scroll', surDefilement],
      ['keydown', surTouche],
    ];
    for (const [type, fn] of ecoutes) document.addEventListener(type, fn, true);
    document.documentElement.addEventListener('pointerleave', surSortiePage);
    return () => {
      clearTimeout(minuterie);
      annulerFermeture();
      for (const [type, fn] of ecoutes) document.removeEventListener(type, fn, true);
      document.documentElement.removeEventListener('pointerleave', surSortiePage);
    };
  }, []);
  return <div ref={bulle} popover="manual" className="info-bulle" aria-hidden="true" />;
}
