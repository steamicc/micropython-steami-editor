// A simulated I2C bus: chips at addresses. A chip has ecrire(octets), lire(n) and, when
// it may stop answering, presente().
export function creerBus(puces = {}) {
  const table = new Map(Object.entries(puces).map(([adresse, puce]) => [Number(adresse), puce]));
  const puceA = (adresse) => {
    const puce = table.get(adresse);
    return puce && (puce.presente?.() ?? true) ? puce : null;
  };
  return {
    repond: (adresse) => puceA(adresse) !== null,
    // False: no chip answers.
    ecrire(adresse, octets) {
      const puce = puceA(adresse);
      if (puce && octets.length > 0) puce.ecrire(octets);
      return puce !== null;
    },
    // null: no chip answers.
    lire: (adresse, n) => puceA(adresse)?.lire(n) ?? null,
  };
}

// The side of the bus of a chip with registers: the first byte written chooses the
// register, then each byte written or read goes to the next one. taille: number of
// registers, after which the first one comes again. avantLecture(registre): called once
// for a whole read, with its first register.
export function creerAccesRegistres({ taille, avantLecture, lireRegistre, ecrireRegistre }) {
  let pointeur = 0;
  const avancer = () => {
    const registre = pointeur;
    pointeur = (pointeur + 1) % taille;
    return registre;
  };
  return {
    ecrire([registre, ...valeurs]) {
      pointeur = registre % taille;
      for (const valeur of valeurs) ecrireRegistre(avancer(), valeur);
    },
    lire(n) {
      avantLecture?.(pointeur);
      return Uint8Array.from({ length: n }, () => lireRegistre(avancer()));
    },
  };
}
