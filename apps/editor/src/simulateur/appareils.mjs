// The devices that the pupil adds to the neighbourhood of the board: each is a peer on the air
// of the tabs (pair.mjs) led by the code of an extension, in a closed room
// (extensions/appareil.mjs). Nothing here knows what a device does. Both modules are loaded
// with the first device: they are not in the page before.

const chargerModules = async () => {
  const [{ creerPair }, { creerAppareil }, piece] = await Promise.all([
    import('./pair.mjs'),
    import('./extensions/appareil.mjs'),
    import('./extensions/piece.js'),
  ]);
  return { creerPair, creerAppareil, ...piece };
};

// ouvrirCanal(): a BroadcastChannel of the air, a new one for each device. carte: the address of
// the board of this tab. surChangement(): liste, or what a device shows, changed. planifier(fn):
// calls fn at the next image. modules(): those of chargerModules(), other ones under Node.
export function creerAppareils({
  ouvrirCanal,
  carte,
  horloge,
  surChangement = () => {},
  planifier,
  modules = chargerModules,
}) {
  let liste = Object.freeze([]);
  let suivant = 1;
  let fichiers = null;
  let ferme = false;

  function changer(suite) {
    liste = Object.freeze(suite);
    surChangement();
  }
  const modifier = (cle, champs) =>
    changer(liste.map((a) => (a.cle === cle ? { ...a, ...champs } : a)));

  function quitter({ appareil, radio }) {
    appareil.fermer();
    radio.fermer();
  }

  return {
    // [{ cle, id, numero, nom, adresse, ouvert, appareil, ... }], in the order they were added.
    // numero: among those of its kind (id). ouvert: its settings show. appareil: see
    // extensions/appareil.mjs. The same array as long as no device comes, goes or changes one
    // of these.
    get liste() {
      return liste;
    },
    // extension: { id, nom, code }, and what the list keeps with it for the screen (origine).
    // surPret(says, cle): what the extension says of itself, { nom, utile }. Rejects when the
    // modules cannot be loaded.
    async ajouter({ id, nom, code, ...reste }, surPret = () => {}) {
      const { creerPair, creerAppareil, ouvrirPiece, ligneDeSyntaxe } = await modules();
      if (ferme) return null;
      const cle = suivant++;
      const radio = creerPair({ canal: ouvrirCanal(), horloge });
      const appareil = creerAppareil({
        ...{
          radio,
          adresseCarte: carte,
          code,
          ouvrirPiece,
          ligneDeSyntaxe,
          surChangement,
          planifier,
        },
        surPret: (dit) => surPret(dit, cle),
      });
      if (fichiers) appareil.programme(fichiers);
      const pareils = liste.filter((a) => a.id === id);
      // Alone, it is shown without its number (nomsDesAppareils): the count starts again.
      const avant = pareils.length === 1 ? [{ ...pareils[0], numero: 1 }] : pareils;
      const numero = Math.max(0, ...avant.map((a) => a.numero)) + 1;
      changer([
        ...liste.map((a) => avant.find((b) => b.cle === a.cle) ?? a),
        { ...reste, cle, id, numero, nom, adresse: radio.adresse, ouvert: true, appareil, radio },
      ]);
      return cle;
    },
    retirer(cle) {
      const parti = liste.find((a) => a.cle === cle);
      if (!parti) return;
      quitter(parti);
      changer(liste.filter((a) => a !== parti));
    },
    deplier: (cle, ouvert) => modifier(cle, { ouvert }),
    // champs: of a device of the list (nom, origine...).
    modifier,
    // The files of the program shown.
    programme(nouveaux) {
      if (nouveaux === fichiers) return;
      fichiers = nouveaux;
      for (const { appareil } of liste) appareil.programme(fichiers);
    },
    // The page closes.
    fermer() {
      ferme = true;
      liste.forEach(quitter);
    },
  };
}

// liste: of creerAppareils() -> Map cle -> 'Carte radio', or 'Carte radio 1' and 'Carte radio
// 2' when there are two of a kind.
export function nomsDesAppareils(liste, numeroter) {
  return new Map(
    liste.map(({ cle, id, nom, numero }) => [
      cle,
      liste.some((a) => a.id === id && a.cle !== cle) ? numeroter(nom, numero) : nom,
    ]),
  );
}
