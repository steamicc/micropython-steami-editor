// The Magnet Sensor of kit A, described as an extension: see slider.mjs.

// i1.15, negative for the pole of the kit magnet.
const intensite = (pourcent) => -Math.round((pourcent / 100) * 32767);
// The kit magnet gives "active" at about -18.8 % (-6144 of i1.15), "inactive" back at 0;
// the threshold of "inactive" is à confirmer (the README says 0 below 12 %).
const SEUIL = 6144;

export default {
  interface: 2,
  nom: 'Magnet Sensor',
  branchements: ['jacdac'],
  utile: { classes: ['MagnetSensor'], parObjet: true },
  demarrer({ jacdac, panneau }) {
    const module = jacdac.brancher({ produit: 1018441315, services: ['magneticfieldlevel'] });
    const [champ] = module.services;
    let actif = false; // what its last event said
    function donner(pourcent) {
      const force = intensite(pourcent);
      champ.changer('strength', force / 32768);
      if (Math.abs(force) >= SEUIL === actif) return;
      actif = !actif;
      champ.envoyer(actif ? 'active' : 'inactive');
    }
    panneau.decrire([
      {
        ...{ type: 'curseur', id: 'force', nom: 'force de l’aimant' },
        ...{ min: 0, max: 100, unite: '%', action: donner },
      },
    ]);
    // Plugged again, its register is at 0 and it has said nothing: the cursor has not moved.
    module.surBranchement((oui) => {
      actif = false;
      if (oui) donner(panneau.lire('force'));
    });
  },
};
