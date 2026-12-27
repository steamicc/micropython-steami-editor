// The RGB Ring of kit A, described as an extension: see slider.mjs.
const LEDS = 8;
const ETEINT = new Uint8Array(3 * LEDS);

export default {
  interface: 3,
  nom: 'RGB Ring',
  branchements: ['jacdac'],
  utile: { classes: ['RgbRing'], parObjet: true },
  demarrer({ jacdac, panneau }) {
    // The module does not say its product.
    const module = jacdac.brancher({
      services: [
        {
          service: 'led',
          valeurs: {
            pixels: ETEINT,
            ...{ brightness: 100 / 255, max_power: 75, num_pixels: LEDS },
          },
        },
      ],
    });
    const [led] = module.services;
    // What the program will read there.
    const ecrites = () => ({ valeur: led.lire('pixels'), luminosite: led.lire('brightness') });
    const montrer = () => panneau.changer('leds', ecrites());
    panneau.decrire([
      { type: 'leds', id: 'leds', nom: 'LED', forme: 'anneau', nombre: LEDS, ...ecrites() },
    ]);
    led.surEcriture('pixels', montrer);
    led.surEcriture('brightness', montrer);
    module.surBranchement((oui) => {
      if (oui) montrer();
      else panneau.changer('leds', { valeur: ETEINT, luminosite: 0 });
    });
  },
};
