// The Slider of kit A, described as an extension (docs/interface.md of steamicc/
// steami-simulator-extensions): alone in its file, it also runs in the room of an extension.

// A step of the module, on 8 bits: 0x00d8, 0x00da... measured on the kit slider.
const registre = (pourcent) => (Math.round((pourcent / 100) * 255) * 256) / 65535;

export default {
  interface: 2,
  nom: 'Slider',
  branchements: ['jacdac'],
  utile: { classes: ['Slider'], parObjet: true },
  demarrer({ jacdac, panneau }) {
    const module = jacdac.brancher({ produit: 1054684252, services: ['potentiometer'] });
    const donner = (pourcent) => module.services[0].changer('position', registre(pourcent));
    panneau.decrire([
      {
        ...{ type: 'curseur', id: 'position', nom: 'position' },
        ...{ min: 0, max: 100, unite: '%', action: donner },
      },
    ]);
    // Plugged again, its register is at 0: the cursor has not moved.
    module.surBranchement((oui) => {
      if (oui) donner(panneau.lire('position'));
    });
  },
};
