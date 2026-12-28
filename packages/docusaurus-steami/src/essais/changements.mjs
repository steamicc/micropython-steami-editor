const attendre = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Combien de fois l'image change, d'une capture à la suivante. Compter les changements et non les
 * images différentes : une animation courte repasse par les mêmes (quatre pour le badge).
 */
export async function changements(image, { captures = 12, pause = () => attendre(60) } = {}) {
  let nombre = 0;
  let avant = await image();
  for (let i = 1; i < captures; i += 1) {
    await pause();
    const vue = await image();
    if (vue !== avant) nombre += 1;
    avant = vue;
  }
  return nombre;
}
