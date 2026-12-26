// The Light Sensor of kit A, described as an extension: see slider.mjs.

export default {
  interface: 2,
  nom: 'Light Sensor',
  branchements: ['jacdac'],
  utile: { classes: ['LightSensor'], parObjet: true },
  demarrer({ jacdac, panneau }) {
    const DEPART = 50; // %
    const module = jacdac.brancher({
      produit: 1017391393,
      services: [{ service: 'lightlevel', valeurs: { light_level: DEPART / 100 } }],
    });
    const donner = (pourcent) => module.services[0].changer('light_level', pourcent / 100);
    panneau.decrire([
      {
        ...{ type: 'curseur', id: 'lumiere', nom: 'lumière', valeur: DEPART },
        ...{ min: 0, max: 100, unite: '%', action: donner },
      },
    ]);
    // Plugged again, its register is at its first value: the cursor has not moved.
    module.surBranchement((oui) => {
      if (oui) donner(panneau.lire('lumiere'));
    });
  },
};
