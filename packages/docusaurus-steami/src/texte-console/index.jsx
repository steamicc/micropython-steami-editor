import React, { forwardRef, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { FitAddon } from '@xterm/addon-fit';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import { Terminal } from '@xterm/xterm';
import { differenceTerminal, sortieErreur } from './terminal.mjs';
import './styles.css';

const LIGNES_AUTO = 12;
const BARRE_DEFILEMENT_PX = 12;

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

function lignesVisibles(texte) {
  const lignes = texte ? texte.split(/\n/).length : 1;
  return Math.max(1, Math.min(LIGNES_AUTO, lignes));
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
  const terminalRef = useRef(null);
  const fitRef = useRef(null);
  const texteRef = useRef('');
  const generationRef = useRef(generation);
  const tracebackRef = useRef(traceback);
  const suiviRef = useRef(true);
  const enAttenteRef = useRef(null);
  const cacheRef = useRef(false);
  const notifierRef = useRef(onEtatDefilement);

  notifierRef.current = onEtatDefilement;

  const notifier = useCallback((suivi, cache) => {
    notifierRef.current?.({ suivi, cache });
  }, []);

  const adapter = useCallback(() => {
    const terminal = terminalRef.current;
    if (!terminal) return;
    const element = conteneurRef.current;
    terminal.options = optionsDeStyle(element);
    if (rempli) fitRef.current?.fit();
    else terminal.resize(terminal.cols, lignesVisibles(texteRef.current));
    if (suiviRef.current) terminal.scrollToBottom();
  }, [rempli]);

  const ecrire = useCallback(
    (terminal, complet) => {
      const generationChangee = generationRef.current !== generation;
      const erreurArrivee = traceback && traceback !== tracebackRef.current;
      const difference = differenceTerminal(texteRef.current, complet);

      if (generationChangee || erreurArrivee) {
        suiviRef.current = true;
        cacheRef.current = false;
        notifier(true, false);
      }

      if (!suiviRef.current && difference === null) {
        enAttenteRef.current = complet;
        return;
      }

      if (generationChangee || erreurArrivee || difference === null) {
        terminal.reset();
        terminal.clear();
        terminal.write(complet, () => {
          if (suiviRef.current) terminal.scrollToBottom();
        });
      } else if (difference) {
        terminal.write(difference, () => {
          if (suiviRef.current) terminal.scrollToBottom();
          else if (!cacheRef.current) {
            cacheRef.current = true;
            notifier(false, true);
          }
        });
      }

      texteRef.current = complet;
      generationRef.current = generation;
      tracebackRef.current = traceback;
      adapter();
    },
    [adapter, generation, notifier, traceback],
  );

  useLayoutEffect(() => {
    const element = conteneurRef.current;
    if (!element) return;

    const terminal = new Terminal({
      ...optionsDeStyle(element),
      rows: rempli ? 8 : 1,
    });
    const fit = rempli ? new FitAddon() : null;
    const unicode = new Unicode11Addon();
    if (fit) terminal.loadAddon(fit);
    terminal.loadAddon(unicode);
    terminal.unicode.activeVersion = '11';
    terminal.open(element);
    terminalRef.current = terminal;
    fitRef.current = fit;

    const defilement = terminal.onScroll((position) => {
      const auBas =
        terminal.buffer.active.baseY - position <= 0 ||
        terminal.buffer.active.baseY - terminal.buffer.active.viewportY <= 0;
      if (auBas) {
        suiviRef.current = true;
        cacheRef.current = false;
        notifier(true, false);
        if (enAttenteRef.current !== null) {
          const suivant = enAttenteRef.current;
          enAttenteRef.current = null;
          terminal.reset();
          terminal.clear();
          terminal.write(suivant, () => terminal.scrollToBottom());
          texteRef.current = suivant;
        }
      } else {
        suiviRef.current = false;
        notifier(false, cacheRef.current);
      }
    });

    const redimensionner = new ResizeObserver(() => adapter());
    redimensionner.observe(element);
    const media = matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', adapter);
    adapter();

    return () => {
      redimensionner.disconnect();
      media.removeEventListener('change', adapter);
      defilement.dispose();
      terminal.dispose();
      terminalRef.current = null;
      fitRef.current = null;
    };
  }, [adapter, notifier, rempli]);

  useLayoutEffect(() => {
    const terminal = terminalRef.current;
    if (!terminal) return;
    ecrire(terminal, sortieErreur(texte, traceback));
  }, [ecrire, generation, texte, traceback]);

  useEffect(() => {
    const element = conteneurRef.current;
    if (!element) return;
    const surDefilement = (event) => {
      const terminal = terminalRef.current;
      if (!terminal || !event.isTrusted) return;
      const { baseY, viewportY } = terminal.buffer.active;
      if (baseY - viewportY > BARRE_DEFILEMENT_PX / terminal.options.fontSize) {
        suiviRef.current = false;
      }
    };
    element.addEventListener('wheel', surDefilement, { passive: true });
    return () => element.removeEventListener('wheel', surDefilement);
  }, []);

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
    />
  );
});

export default TexteConsole;
