// The devices that the pupil adds to the neighbourhood of the board: each is a peer on the air
// of the tabs (pair.mjs) led by an extension (appareils/catalogue.mjs). Nothing here knows
// what a device does. pair.mjs and the extension are loaded with the first one: they are not in
// the page before.
//
// An extension exports:
//   creer({ radio, carte, surChangement }) -> appareil: starts the device. radio: that of
//     creerPair() (pair.mjs), to advertise, listen, connect. carte: the address of the board of
//     this tab ('c0:01:02:03:04:05'). surChangement(): to call when what Vue shows has changed.
//   Vue({ appareil }): its settings, a React component, in the unfolded row.
// appareil: whatever Vue needs, and
//   programme(fichiers), optional: the files of the program shown, [{ nom, contenu }], when
//     the device is added and at each change;
//   fermer(): it is removed, or the page closes; its radio is closed after it.
import { CATALOGUE } from './appareils/catalogue.mjs';

// ouvrirCanal(): a BroadcastChannel of the air, a new one for each device. surChangement():
// liste, or what a device shows, changed.
export function creerAppareils({
  ouvrirCanal,
  carte,
  horloge,
  surChangement = () => {},
  catalogue = CATALOGUE,
}) {
  let liste = Object.freeze([]);
  let suivant = 1;
  let fichiers = null;
  let ferme = false;

  function changer(suite) {
    liste = Object.freeze(suite);
    surChangement();
  }

  function quitter({ appareil, radio }) {
    appareil.fermer();
    radio.fermer();
  }

  return {
    // [{ cle, id, numero, nom, adresse, ouvert, appareil, Vue }], in the order they were added.
    // numero: among those of its kind. ouvert: its settings show. The same array as long as
    // no device comes or goes, folds or unfolds.
    get liste() {
      return liste;
    },
    // id: of the catalogue. Rejects when the extension cannot be loaded.
    async ajouter(id) {
      const { charger, nom } = catalogue.find((e) => e.id === id);
      const [{ creerPair }, { creer, Vue }] = await Promise.all([import('./pair.mjs'), charger()]);
      if (ferme) return;
      const radio = creerPair({ canal: ouvrirCanal(), horloge });
      const appareil = creer({ radio, carte, surChangement });
      if (fichiers) appareil.programme?.(fichiers);
      const pareils = liste.filter((a) => a.id === id);
      // Alone, it is shown without its number (nomsDesAppareils): the count starts again.
      const avant = pareils.length === 1 ? [{ ...pareils[0], numero: 1 }] : pareils;
      const numero = Math.max(0, ...avant.map((a) => a.numero)) + 1;
      const cle = suivant++;
      changer([
        ...liste.map((a) => avant.find((b) => b.cle === a.cle) ?? a),
        { cle, id, numero, nom, adresse: radio.adresse, ouvert: true, appareil, Vue, radio },
      ]);
    },
    retirer(cle) {
      const parti = liste.find((a) => a.cle === cle);
      if (!parti) return;
      quitter(parti);
      changer(liste.filter((a) => a !== parti));
    },
    deplier(cle, ouvert) {
      changer(liste.map((a) => (a.cle === cle ? { ...a, ouvert } : a)));
    },
    // The files of the program shown.
    programme(nouveaux) {
      if (nouveaux === fichiers) return;
      fichiers = nouveaux;
      for (const { appareil } of liste) appareil.programme?.(fichiers);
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
