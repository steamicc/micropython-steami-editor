// State and saving of the current project, without React: the hook only plugs
// it in (useSyncExternalStore). Timers, storage, locks, channel and the
// emergency storage are injected, so node:test can drive everything.
//
// State: { projet, lectureSeule, etatEnregistrement } with
// etatEnregistrement = 'chargement' | 'enAttente' | 'enregistre' | 'erreur' | 'conflit'.
import {
  ajouterFichier,
  modifierFichier,
  nouveauProjet,
  renommerFichier,
  renommerProjet,
  supprimerFichier,
} from './projet.mjs';
import { ouvrirStockage } from './stockage.mjs';
import { creerVerrou, NOM_CANAL } from './verrou.mjs';
import { creerVerrouProjet } from './verrouWeb.mjs';

export const DELAI_ENREGISTREMENT = 800;
export const CLE_SECOURS = 'steami-editeur.secours.v1';

function copieValide(brut) {
  return (
    brut &&
    typeof brut.id === 'string' &&
    typeof brut.modifieLe === 'number' &&
    brut.projet?.id === brut.id &&
    Array.isArray(brut.projet.fichiers)
  );
}

export function creerControleur({
  ouvrirBase = ouvrirStockage,
  locks = globalThis.navigator?.locks,
  CanalImpl = globalThis.BroadcastChannel,
  secours = globalThis.localStorage,
  minuteurs = { set: (f, d) => setTimeout(f, d), clear: (t) => clearTimeout(t) },
  creerProjet = nouveauProjet,
  persistance = () => globalThis.navigator?.storage?.persist?.(),
  fabriqueVerrou = null, // tests: (projetId, surChangement) => { initial, fermer }
  delai = DELAI_ENREGISTREMENT,
  suffixeCopie = '(copie)',
} = {}) {
  let etat = { projet: null, lectureSeule: false, etatEnregistrement: 'chargement' };
  const abonnes = new Set();
  let base = null;
  let courant = null; // latest project, also between two publications
  let connu = 0; // modifieLe loaded or written last by this tab
  let minuteur = null;
  let chaine = Promise.resolve(); // writes, one after the other
  let verrou = null;
  let canal = null;
  let generation = 0;
  let persistanceDemandee = false;

  function publier(partie) {
    etat = { ...etat, ...partie };
    for (const f of abonnes) f();
  }

  function lireSecours() {
    try {
      const brut = JSON.parse(secours?.getItem(CLE_SECOURS));
      return copieValide(brut) ? brut : null;
    } catch {
      return null;
    }
  }

  function effacerSecours(id) {
    try {
      if (id === undefined || lireSecours()?.id === id) secours?.removeItem(CLE_SECOURS);
    } catch {
      // Nothing to do.
    }
  }

  function demanderPersistance() {
    if (persistanceDemandee) return;
    persistanceDemandee = true;
    // Ask the browser not to evict the data; a refusal changes nothing.
    try {
      persistance()?.catch?.(() => {});
    } catch {
      // Ignored.
    }
  }

  // --- writing ---

  async function ecrire() {
    if (etat.lectureSeule || !base || !courant || etat.etatEnregistrement === 'conflit') return;
    const p = courant;
    if (p.modifieLe === connu) {
      if (etat.etatEnregistrement === 'enAttente') publier({ etatEnregistrement: 'enregistre' });
      return;
    }
    try {
      const r = await base.enregistrerSiAJour(p, connu);
      if (!r.ok) {
        publier({ etatEnregistrement: 'conflit' });
        return;
      }
      connu = p.modifieLe;
      effacerSecours(p.id);
      demanderPersistance();
      canal?.postMessage({ type: 'enregistre', projetId: p.id, modifieLe: p.modifieLe });
      publier({ etatEnregistrement: courant === p ? 'enregistre' : 'enAttente' });
    } catch {
      publier({ etatEnregistrement: 'erreur' });
    }
  }

  // Writes what is pending now; the promise settles when it is done.
  function sauver() {
    minuteurs.clear(minuteur);
    minuteur = null;
    const tache = chaine.then(ecrire);
    chaine = tache.catch(() => {});
    return tache;
  }

  function appliquer(fonction, { immediat }) {
    // Read-only while loading, held by another tab, or in conflict (the editor
    // must be read-only then too: what is typed would not be saved).
    if (
      etat.lectureSeule ||
      !courant ||
      etat.etatEnregistrement === 'chargement' ||
      etat.etatEnregistrement === 'conflit'
    ) {
      return;
    }
    const suivant = fonction(courant);
    if (suivant === courant) return;
    courant = suivant;
    minuteurs.clear(minuteur);
    minuteur = null;
    if (!base) {
      publier({ projet: suivant });
      return;
    }
    publier({ projet: suivant, etatEnregistrement: 'enAttente' });
    if (immediat) {
      sauver();
    } else {
      minuteur = minuteurs.set(() => {
        minuteur = null;
        sauver();
      }, delai);
    }
  }

  // --- reading back ---

  async function relire(id) {
    const frais = await base?.lire(id);
    if (!frais) return false;
    courant = frais;
    connu = frais.modifieLe;
    return true;
  }

  function ouvrirCanal(g) {
    fermerCanal();
    if (!CanalImpl) return;
    canal = new CanalImpl(NOM_CANAL);
    canal.onmessage = async ({ data }) => {
      // The holder saved: a read-only tab shows the new version.
      if (g !== generation || data?.type !== 'enregistre') return;
      if (!etat.lectureSeule || data.projetId !== courant?.id || data.modifieLe <= connu) return;
      try {
        if (await relire(data.projetId)) {
          if (g === generation) publier({ projet: courant });
        }
      } catch {
        // Keep what is shown.
      }
    };
  }

  function fermerCanal() {
    canal?.close();
    canal = null;
  }

  // --- lock ---

  async function changementVerrou(seule, g) {
    if (g !== generation) return;
    if (seule) {
      // Never drop pending keystrokes: write them before going read-only.
      await sauver();
      if (g === generation) publier({ lectureSeule: true });
      return;
    }
    // The other tab left: take what it saved before allowing edits.
    const id = courant?.id;
    try {
      await relire(id);
    } catch {
      // Keep the copy we have.
    }
    if (g !== generation || courant?.id !== id) return;
    // The other tab may have left keystrokes in the emergency copy only.
    const copie = lireSecours();
    const repris = copie?.id === id && copie.modifieLe > connu;
    if (repris) courant = copie.projet;
    publier({
      projet: courant,
      lectureSeule: false,
      etatEnregistrement: repris ? 'enAttente' : 'enregistre',
    });
    if (repris) await sauver();
  }

  // `publication` settles once the project is published: a change of lock that
  // arrives sooner waits for it, so it is not overwritten by the first state.
  function verrouPour(projetId, g, publication) {
    const changement = (seule) => publication.then(() => changementVerrou(seule, g));
    if (fabriqueVerrou) return fabriqueVerrou(projetId, changement);
    if (locks) {
      return creerVerrouProjet({
        projetId,
        locks,
        surPromotion: () => changement(false),
      });
    }
    // Fallback without Web Locks: BroadcastChannel lock.
    let resoudre;
    const initial = new Promise((resolve) => {
      resoudre = resolve;
    });
    let premier = true;
    const v = creerVerrou({
      projetId,
      CanalImpl,
      surChangement(seule) {
        if (premier) {
          premier = false;
          resoudre(seule);
          return undefined;
        }
        return changement(seule);
      },
    });
    return { initial, fermer: () => v.fermer() };
  }

  async function ouvrir(projet, g) {
    courant = projet;
    let publie;
    const publication = new Promise((resolve) => {
      publie = resolve;
    });
    const v = verrouPour(projet.id, g, publication);
    verrou = v;
    const seule = await v.initial;
    if (g !== generation) {
      publie();
      await v.fermer();
      return;
    }
    ouvrirCanal(g);
    const enAttente = !seule && projet.modifieLe !== connu;
    publier({
      projet,
      lectureSeule: seule,
      etatEnregistrement: enAttente ? 'enAttente' : 'enregistre',
    });
    publie();
    if (enAttente) await sauver();
  }

  // --- life cycle ---

  async function demarrer() {
    const g = ++generation;
    etat = { projet: null, lectureSeule: false, etatEnregistrement: 'chargement' };
    for (const f of abonnes) f();
    let depart;
    try {
      base = await ouvrirBase();
      if (g !== generation) return;
      const liste = await base.lister();
      if (g !== generation) return;
      depart = liste.length > 0 ? await base.lire(liste[0].id) : undefined;
      if (g !== generation) return;
      connu = depart?.modifieLe ?? 0;
      // Keystrokes saved in localStorage when the last page left too fast.
      const copie = lireSecours();
      if (copie) {
        const enBase = copie.id === depart?.id ? depart : await base.lire(copie.id);
        if (g !== generation) return;
        if (copie.modifieLe > (enBase?.modifieLe ?? 0)) {
          depart = copie.projet;
          connu = enBase?.modifieLe ?? 0;
        } else {
          effacerSecours(copie.id);
        }
      }
      if (!depart) {
        depart = creerProjet();
        connu = 0;
      }
    } catch {
      // IndexedDB refused (private mode, quota): work in memory.
      if (g !== generation) return;
      base = null;
      courant = lireSecours()?.projet ?? courant ?? creerProjet();
      publier({ projet: courant, lectureSeule: false, etatEnregistrement: 'erreur' });
      return;
    }
    await ouvrir(depart, g);
  }

  async function arreter() {
    generation += 1;
    const b = base;
    const v = verrou;
    // Write what is pending, then free the lock.
    await sauver();
    fermerCanal();
    await v?.fermer();
    b?.fermer?.();
  }

  return {
    getEtat: () => etat,
    abonner(f) {
      abonnes.add(f);
      return () => abonnes.delete(f);
    },
    demarrer,
    arreter,
    modifierFichier: (nom, contenu) =>
      appliquer((p) => modifierFichier(p, nom, contenu), { immediat: false }),
    ajouterFichier: (nom) => appliquer((p) => ajouterFichier(p, nom), { immediat: true }),
    renommerFichier: (a, n) => appliquer((p) => renommerFichier(p, a, n), { immediat: true }),
    supprimerFichier: (nom) => appliquer((p) => supprimerFichier(p, nom), { immediat: true }),
    renommerProjet: (nom) => appliquer((p) => renommerProjet(p, nom), { immediat: true }),
    // Waits for the pending write, frees the lock, then opens another project.
    async ouvrirProjet(id) {
      await sauver();
      if (!base) return false;
      const autre = await base.lire(id);
      if (!autre) return false;
      await verrou?.fermer();
      fermerCanal();
      const g = ++generation;
      connu = autre.modifieLe;
      publier({ projet: null, lectureSeule: false, etatEnregistrement: 'chargement' });
      await ouvrir(autre, g);
      return true;
    },
    // After a conflict: keep this tab's version as a new project "<nom> (copie)",
    // saved and opened; the other version stays untouched in the base.
    async garderCopie() {
      if (!courant || !base || etat.etatEnregistrement !== 'conflit') return;
      minuteurs.clear(minuteur);
      minuteur = null;
      const copie = {
        ...courant,
        id: globalThis.crypto.randomUUID(),
        nom: `${courant.nom} ${suffixeCopie}`,
        modifieLe: Date.now(),
      };
      // Publish 'chargement' first: a page that leaves during the awaits below
      // must not write the conflicting version as an emergency copy.
      publier({ projet: null, lectureSeule: false, etatEnregistrement: 'chargement' });
      await verrou?.fermer();
      fermerCanal();
      const g = ++generation;
      connu = 0;
      await ouvrir(copie, g);
    },
    // After a conflict: drop this tab's copy and take the saved one.
    async recharger() {
      if (!courant || !base) return;
      minuteurs.clear(minuteur);
      minuteur = null;
      if (await relire(courant.id)) publier({ projet: courant, etatEnregistrement: 'enregistre' });
    },
    // Synchronous: the page is leaving. Keep pending keystrokes in localStorage
    // (an IndexedDB write may not finish), and try the usual write too.
    surDepart() {
      const e = etat.etatEnregistrement;
      // 'chargement': a project is being swapped (garderCopie, ouvrirProjet),
      // `courant` is not the project of the screen yet.
      if (etat.lectureSeule || !courant || e === 'conflit' || e === 'chargement') return;
      if (courant.modifieLe === connu) return;
      try {
        secours?.setItem(
          CLE_SECOURS,
          JSON.stringify({ id: courant.id, modifieLe: courant.modifieLe, projet: courant }),
        );
      } catch {
        // Nothing more to do.
      }
      sauver();
    },
    surCache() {
      if (minuteur) sauver();
    },
  };
}
