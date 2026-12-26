// The devices around the board, that the pupil adds or that come alone for a program that names
// their module (extensions/duSite.mjs): each is led by the code of an extension, in a closed room,
// which asks for its connections to the board, the radio for one (extensions/appareil.mjs). Nothing
// here knows what a device does. These modules are loaded with the first device: they are not in
// the page before, but for the Jacdac connection, that kit A uses too.

import { creerBranchementJacdac } from './extensions/branchements/jacdac.mjs';
import { placeDe } from './extensions/catalogue.mjs';

// Not in branchements/jacdac.mjs: the modules of kit A use it without this table.
const chargerTable = async () =>
  (await import('./extensions/servicesJacdac.json')).default.services;

const chargerModules = async () => {
  const [radio, { creerAppareil }, piece] = await Promise.all([
    import('./extensions/branchements/radio.mjs'),
    import('./extensions/appareil.mjs'),
    import('./extensions/piece.js'),
  ]);
  return {
    ...radio,
    creerBranchementJacdac: (options) => creerBranchementJacdac({ chargerTable, ...options }),
    creerAppareil,
    ...piece,
  };
};

// ouvrirCanal(): a BroadcastChannel of the air, a new one for each device. carte: the address of
// the board of this tab. externes: creerModulesExternes(). surChangement(): liste, or what a device
// shows, changed. planifier(fn): calls fn at the next image. modules(): those of chargerModules(),
// other ones under Node.
export function creerAppareils({
  ouvrirCanal,
  carte,
  externes,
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

  const quitter = ({ appareil }) => appareil.fermer();

  return {
    // [{ cle, id, numero, nom, adresse, place, ouvert, appareil, ... }], in the order they were
    // added. numero: among those of its kind (id). rang: the place kept for its Jacdac module as
    // long as it is in the list, after those of its kind (reserver() of modulesExternes.mjs),
    // whichever starts first; null for a neighbour, or when none is left. adresse: of its radio,
    // null as long as it has none. place: placeDe() of extensions/catalogue.mjs, where lieuDe()
    // says where it shows. branchements, utile: as extensions/catalogue.mjs, those kept with its
    // extension, then what its code says. ouvert: its settings show. appareil: see
    // extensions/appareil.mjs. The same array as long as no device comes, goes or changes one of
    // these.
    get liste() {
      return liste;
    },
    // extension: { id, nom, code }, and what the list keeps with it for the screen (origine). place:
    // that of the menu, as long as its code has not said its connections.
    // surPret(says, cle): what the extension says of itself (extensions/appareil.mjs). Rejects
    // when the modules cannot be loaded.
    async ajouter({ id, nom, code, place = 'voisins', ...reste }, surPret = () => {}) {
      const venus = await modules();
      if (ferme) return null;
      const { creerAppareil, ouvrirPiece, ligneDeSyntaxe } = venus;
      const cle = suivant++;
      const pareils = liste.filter((a) => a.id === id);
      const apres = Math.max(-1, ...pareils.map((a) => a.rang ?? -1));
      const rang = place === 'jacdac' ? (externes?.reserver?.(apres) ?? null) : null;
      const branchements = {
        radio: venus.creerBranchementRadio({ ouvrirCanal, adresseCarte: carte, horloge }),
        jacdac: venus.creerBranchementJacdac({ externes, rang }),
      };
      const appareil = creerAppareil({
        ...{
          branchements,
          code,
          ouvrirPiece,
          ligneDeSyntaxe,
          surChangement,
          planifier,
        },
        surPret(dit) {
          // With the opening of its radio: a neighbour whose address is not here is a board.
          const { branchements, utile } = dit;
          modifier(cle, { adresse: appareil.adresse, place: placeDe(dit), branchements, utile });
          surPret(dit, cle);
        },
      });
      if (fichiers) appareil.programme(fichiers);
      // Alone, it is shown without its number (nomsDesAppareils): the count starts again.
      const avant = pareils.length === 1 ? [{ ...pareils[0], numero: 1 }] : pareils;
      const numero = Math.max(0, ...avant.map((a) => a.numero)) + 1;
      changer([
        ...liste.map((a) => avant.find((b) => b.cle === a.cle) ?? a),
        { ...reste, cle, id, numero, rang, nom, adresse: null, place, ouvert: true, appareil },
      ]);
      return cle;
    },
    retirer(cle) {
      const parti = liste.find((a) => a.cle === cle);
      if (!parti) return;
      quitter(parti);
      externes?.liberer?.(parti.rang);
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
