// MCP23009E: the expander of the D-pad, at the level of its registers (Microchip
// datasheet DS20002121). Only buttons are wired here: pressed, they pull their pin down.
import { creerAccesRegistres } from './bus.mjs';

const IODIR = 0x00;
const IPOL = 0x01;
const GPINTEN = 0x02;
const DEFVAL = 0x03;
const INTCON = 0x04;
const IOCON = 0x05;
const GPPU = 0x06;
const INTF = 0x07;
const INTCAP = 0x08;
const GPIO = 0x09;
const OLAT = 0x0a;
const NB_REGISTRES = 11;

// IOCON
const INTPOL = 0x02;
const INTCC = 0x01;

// surInt(niveau): the level of the INT pin has changed. tirages: the pins that the board
// pulls up itself, a bit each. surLecture(pins): GPIO is read while these pins are pulled down
// by their button, a bit each.
export function creerMcp23009e({ surInt, tirages = 0, surLecture }) {
  const r = new Uint8Array(NB_REGISTRES);
  let appuyees = 0; // pins that a button pulls down
  let enService = false;
  let niveauInt = 1;

  // What GPIO gives: the level of the inputs, high with a pull-up only, of the chip or of the board, then the outputs.
  const port = () =>
    (((r[GPPU] | tirages) & ~appuyees & r[IODIR]) ^ (r[IPOL] & r[IODIR])) | (r[OLAT] & ~r[IODIR]);

  function signaler() {
    const niveau = (r[INTF] !== 0) === ((r[IOCON] & INTPOL) !== 0) ? 1 : 0;
    if (niveau === niveauInt) return;
    niveauInt = niveau;
    surInt(niveau);
  }

  // The first change is kept: the next ones leave no trace until it is read.
  function capturer(bits) {
    if (r[INTF] === 0 && bits !== 0) {
      r[INTF] = bits;
      r[INTCAP] = port();
    }
    signaler();
  }
  // The pins compared with DEFVAL, not with their former level.
  const differents = () => r[GPINTEN] & r[IODIR] & r[INTCON] & (port() ^ r[DEFVAL]);

  function varier(changer) {
    const avant = port();
    changer();
    const changes = r[GPINTEN] & r[IODIR] & ~r[INTCON] & (port() ^ avant);
    capturer(changes | differents());
  }
  function effacer() {
    r[INTF] = 0;
    capturer(differents());
  }

  return {
    ...creerAccesRegistres({
      taille: NB_REGISTRES,
      lireRegistre(registre) {
        const valeur = registre === GPIO ? port() : r[registre];
        if (registre === GPIO) surLecture?.(appuyees);
        if (registre === (r[IOCON] & INTCC ? INTCAP : GPIO)) effacer();
        return valeur;
      },
      ecrireRegistre(registre, valeur) {
        if (registre === INTF || registre === INTCAP) return; // read only
        varier(() => (r[registre === GPIO ? OLAT : registre] = valeur));
      },
    }),
    presente: () => enService,
    // The level of the reset pin: 0 holds the chip in reset.
    reset(niveau) {
      enService = niveau === 1;
      r.fill(0);
      r[IODIR] = 0xff;
      signaler();
    },
    appuyer(broche, appuyee) {
      const masque = 1 << broche;
      varier(() => (appuyees = appuyee ? appuyees | masque : appuyees & ~masque));
    },
  };
}
