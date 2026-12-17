// Can this browser talk to the board? WebUSB exists only in Chrome, Edge and
// Chromium; elsewhere the editing, the saving and the sharing still work.
import { etatWebUSB } from '@steamicc/board-connection/carte-logique';

function estFenetrePrincipale() {
  try {
    return typeof window === 'undefined' || window.top === window.self;
  } catch {
    // A cross-origin parent: the page is in a frame.
    return false;
  }
}

// false without navigator.usb, and in a frame (USB is forbidden there).
export function webusbDisponible(nav = globalThis.navigator, principale = estFenetrePrincipale()) {
  return etatWebUSB(nav, principale) === 'ok';
}
