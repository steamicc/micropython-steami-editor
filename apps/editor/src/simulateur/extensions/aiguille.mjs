// The needle of a dial (PanneauExtension.jsx), which goes to its value by itself, at the speed that
// the extension gives once. No image is asked for when it does not move, nor when nobody sees it.

// Values: parts of the dial, 0 to 1. dessiner(part): draws the needle there. maintenant(): ms.
// planifier(fn): calls fn at the next image, gives what annuler() takes.
export function creerAiguille({
  dessiner,
  maintenant = () => performance.now(),
  planifier = (fn) => requestAnimationFrame(fn),
  annuler = (image) => cancelAnimationFrame(image),
}) {
  let depart = null;
  let cible = null;
  let vitesse = null; // parts per second, null: at once
  let debut = 0;
  let visible = false;
  let image = null;

  function position() {
    const reste = cible - depart;
    const parcouru = (vitesse * (maintenant() - debut)) / 1000;
    if (vitesse === null || Math.abs(reste) <= parcouru) return cible;
    return depart + Math.sign(reste) * parcouru;
  }

  function avancer() {
    if (image !== null) annuler(image);
    image = null;
    const part = position();
    dessiner(part);
    if (!visible || part === cible) return;
    image = planifier(() => {
      image = null;
      avancer();
    });
  }

  return {
    // From where it is now. The first value is there at once. allure: parts per second; null, or
    // too great to be a number: at once.
    viser(part, demandee) {
      const allure = Number.isFinite(demandee) ? demandee : null;
      if (part === cible && allure === vitesse) return;
      depart = cible === null ? part : position();
      debut = maintenant();
      cible = part;
      vitesse = allure;
      avancer();
    },
    // Whether the pupil sees it.
    montrer(oui) {
      visible = oui;
      if (cible !== null) avancer();
    },
    fermer() {
      if (image !== null) annuler(image);
      image = null;
    },
  };
}
