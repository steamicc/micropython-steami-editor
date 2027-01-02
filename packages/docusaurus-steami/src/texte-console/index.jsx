import React, { forwardRef, useLayoutEffect, useRef } from 'react';
import { FitAddon } from '@xterm/addon-fit';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import { Terminal } from '@xterm/xterm';
import { differenceTerminal, sortieErreur } from './terminal.mjs';
import './styles.css';

const LIGNES_AUTO = 12;
const MARGE_MOLETTE_PX = 8;

function valeurPx(valeur, repli) {
  const nombre = Number.parseFloat(valeur);
  return Number.isFinite(nombre) ? nombre : repli;
}

function optionsDeStyle(element) {
  const style = getComputedStyle(element);
  const fontSize = valeurPx(style.fontSize, 13);
  const lineHeight = valeurPx(style.lineHeight, 18) / fontSize;
  return {
    allowProposedApi: true,
    convertEol: true,
    cursorBlink: false,
    disableStdin: true,
    fontFamily: style.fontFamily,
    fontSize,
    lineHeight,
    minimumContrastRatio: 4.5,
    screenReaderMode: true,
    scrollback: 2000,
    scrollOnUserInput: false,
    smoothScrollDuration: 0,
    theme: {
      background: style.backgroundColor,
      foreground: style.color,
      cursor: style.backgroundColor,
      cursorAccent: style.backgroundColor,
      selectionBackground: '#4a5568',
      selectionForeground: '#ffffff',
    },
  };
}

function transmettreRef(ref, element) {
  if (typeof ref === 'function') ref(element);
  else if (ref) ref.current = element;
}

// Shared renderer for the editor and the wiki. The parent keeps ownership of
// framing, errors, input fields and controls; this component owns terminal semantics.
const TexteConsole = forwardRef(function TexteConsole(
  {
    texte = '',
    traceback = '',
    generation = 0,
    className = '',
    rempli = false,
    ariaLabel,
    onEtatDefilement,
    ...props
  },
  ref,
) {
  const conteneurRef = useRef(null);
  const surfaceRef = useRef(null);
  const actualiserRef = useRef(null);
  const notifierRef = useRef(onEtatDefilement);
  notifierRef.current = onEtatDefilement;

  useLayoutEffect(() => {
    const conteneur = conteneurRef.current;
    const surface = surfaceRef.current;
    const initiales = optionsDeStyle(conteneur);
    const terminal = new Terminal({ ...initiales, rows: rempli ? 8 : 1 });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.loadAddon(new Unicode11Addon());
    terminal.unicode.activeVersion = '11';
    terminal.open(surface);

    let styles = initiales;
    let suivi = true;
    let ecritureEnCours = false;
    let remplacementEnCours = false;
    let redimensionnement = false;
    let cache = false;
    let dernierEtat;
    let affiche = { texte: '', traceback: '', generation: null };
    let recu = affiche;

    function synchroniserGeometrie() {
      const dimensions = fit.proposeDimensions();
      if (!dimensions) return;
      const { baseY, viewportY } = terminal.buffer.active;
      const anciennesLignes = terminal.rows;
      let lignes = dimensions.rows;
      redimensionnement = true;
      if (!rempli) {
        if (dimensions.cols !== terminal.cols) terminal.resize(dimensions.cols, terminal.rows);
        const tampon = terminal.buffer.active;
        lignes = Math.min(LIGNES_AUTO, tampon.baseY + tampon.cursorY + 1);
      }
      if (dimensions.cols !== terminal.cols || lignes !== terminal.rows) {
        terminal.resize(dimensions.cols, lignes);
        const tamponRedimensionne = terminal.buffer.active;
        if (
          !suivi &&
          (tamponRedimensionne.viewportY === tamponRedimensionne.baseY ||
            tamponRedimensionne.length <= lignes ||
            (lignes > anciennesLignes && lignes - anciennesLignes >= baseY - viewportY))
        ) {
          suivi = true;
          terminal.scrollToBottom();
        }
      }
      redimensionnement = false;
      notifier();
    }

    function adapter() {
      const suivants = optionsDeStyle(conteneur);
      if (styles.fontFamily !== suivants.fontFamily)
        terminal.options.fontFamily = suivants.fontFamily;
      if (styles.fontSize !== suivants.fontSize) terminal.options.fontSize = suivants.fontSize;
      if (styles.lineHeight !== suivants.lineHeight)
        terminal.options.lineHeight = suivants.lineHeight;
      if (
        styles.theme.background !== suivants.theme.background ||
        styles.theme.foreground !== suivants.theme.foreground
      ) {
        terminal.options.theme = suivants.theme;
      }
      styles = suivants;
      synchroniserGeometrie();
    }

    function notifier() {
      if (dernierEtat?.suivi === suivi && dernierEtat.cache === cache) return;
      dernierEtat = { suivi, cache };
      notifierRef.current?.(dernierEtat);
    }

    function ecrire() {
      if (ecritureEnCours || !suivi || recu === affiche) return;
      const difference = differenceTerminal(affiche.texte, recu.texte);
      const remplacer = affiche.generation !== recu.generation || difference === null;
      const texteAEcrire = remplacer ? `\u001bc${recu.texte}` : difference;
      affiche = recu;
      // RIS is written in the same queue as the content, so an old generation
      // cannot reappear after a newer reset.
      ecritureEnCours = true;
      remplacementEnCours = remplacer;
      if (!texteAEcrire) {
        ecritureEnCours = false;
        if (!rempli) synchroniserGeometrie();
        return;
      }
      terminal.write(texteAEcrire, () => {
        if (remplacementEnCours) {
          suivi = true;
        }
        if (suivi) terminal.scrollToBottom();
        if (!rempli) synchroniserGeometrie();
        remplacementEnCours = false;
        ecritureEnCours = false;
        ecrire();
      });
    }

    actualiserRef.current = (suivant) => {
      const erreurReprise =
        !suivi &&
        suivant.traceback &&
        suivant.traceback !== recu.traceback &&
        suivant.generation === recu.generation;
      if (
        suivant.generation !== recu.generation ||
        (suivant.traceback && suivant.traceback !== recu.traceback)
      ) {
        suivi = true;
      }
      recu = suivant;
      if (erreurReprise) {
        affiche = recu;
        cache = false;
        terminal.write(`\u001bc${sortieErreur('', suivant.traceback)}`, () =>
          terminal.scrollToBottom(),
        );
      } else if (!suivi && recu.texte !== affiche.texte) {
        cache = true;
      }
      notifier();
      if (!erreurReprise) ecrire();
    };

    const defilement = terminal.onScroll(() => {
      if (redimensionnement || remplacementEnCours) return;
      const { baseY, viewportY } = terminal.buffer.active;
      suivi = viewportY === baseY;
      if (suivi) cache = false;
      notifier();
      if (suivi) ecrire();
    });

    const surTouche = (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || (event.shiftKey && event.key !== ' '))
        return;
      const page = Math.max(1, terminal.rows - 1);
      switch (event.key) {
        case 'ArrowUp':
          terminal.scrollLines(-1);
          break;
        case 'ArrowDown':
          terminal.scrollLines(1);
          break;
        case 'PageUp':
          terminal.scrollLines(-page);
          break;
        case 'PageDown':
          terminal.scrollLines(page);
          break;
        case 'Home':
          terminal.scrollToTop();
          break;
        case 'End':
          terminal.scrollToBottom();
          break;
        case ' ':
          terminal.scrollLines(event.shiftKey ? -page : page);
          break;
        default:
          return;
      }
      event.preventDefault();
      event.stopPropagation();
    };
    conteneur.addEventListener('keydown', surTouche, true);

    // Keep an isolated touch of the trackpad from pausing the stream.
    let cumulMolette = 0;
    let derniereMolette = 0;
    function surMolette(event) {
      if (!suivi || event.deltaMode !== 0 || event.deltaY >= 0 || event.ctrlKey || event.shiftKey) {
        cumulMolette = 0;
        return;
      }
      if (event.timeStamp - derniereMolette > 150) cumulMolette = 0;
      derniereMolette = event.timeStamp;
      cumulMolette -= event.deltaY;
      if (cumulMolette >= MARGE_MOLETTE_PX) {
        cumulMolette = 0;
        return;
      }
      event.preventDefault();
      event.stopPropagation();
    }
    conteneur.addEventListener('wheel', surMolette, { capture: true, passive: false });
    const verifierMolette = () => {
      requestAnimationFrame(() => {
        const { baseY, viewportY } = terminal.buffer.active;
        suivi = viewportY === baseY;
        if (suivi) cache = false;
        notifier();
        if (suivi) ecrire();
      });
    };
    conteneur.addEventListener('wheel', verifierMolette, { passive: true });

    const taille = new ResizeObserver(adapter);
    taille.observe(surface);
    const theme = new MutationObserver(adapter);
    for (let element = conteneur; element; element = element.parentElement) {
      theme.observe(element, { attributeFilter: ['class', 'data-theme', 'style'] });
    }
    const media = matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', adapter);
    document.fonts?.addEventListener('loadingdone', adapter);
    adapter();

    return () => {
      actualiserRef.current = null;
      taille.disconnect();
      theme.disconnect();
      media.removeEventListener('change', adapter);
      document.fonts?.removeEventListener('loadingdone', adapter);
      conteneur.removeEventListener('keydown', surTouche, true);
      conteneur.removeEventListener('wheel', surMolette, true);
      conteneur.removeEventListener('wheel', verifierMolette);
      defilement.dispose();
      terminal.dispose();
    };
  }, [rempli]);

  useLayoutEffect(() => {
    actualiserRef.current?.({ texte: sortieErreur(texte, traceback), traceback, generation });
  }, [generation, texte, traceback, rempli]);

  return (
    <div
      {...props}
      ref={(element) => {
        conteneurRef.current = element;
        transmettreRef(ref, element);
      }}
      className={`texte-console-terminal ${className}`}
      data-rempli={rempli}
      role="region"
      aria-label={ariaLabel}
      tabIndex={props.tabIndex ?? 0}
    >
      <div className="texte-console-surface" ref={surfaceRef} />
    </div>
  );
});

export default TexteConsole;
