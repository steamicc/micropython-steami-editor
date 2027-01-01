// State and saving of the current project, without React: the hook only plugs
// it in (useSyncExternalStore). Timers, storage, locks, channel and the
// emergency storage are injected, so node:test can drive everything.
//
// State: { projet, lectureSeule, etatEnregistrement, nonEnregistre } with
// etatEnregistrement = 'chargement' | 'enAttente' | 'enregistre' | 'erreur' | 'conflit'.
// `nonEnregistre` is true when closing the page would lose typed work.
//
// Changing project (ouvrirProjet, creerEtOuvrir, supprimerProjet, recharger)
// never overwrites the current one: the pending write is waited for, the lock
// is freed, then the other project is opened. A project that could not be
// saved ('erreur', 'conflit' with work in it) is not left unless the caller
// says so: the answer is 'bloque' and the interface asks the student.
import {
  ajouterFichier,
  avecSuffixe,
  projetAcceptable,
  modifierFichier,
  nomLibre,
  nouveauProjet,
  renommerFichier,
  renommerProjet,
  supprimerFichier,
} from './projet.mjs';
import { stockageDuNavigateur } from '../stockageLocal.mjs';
import { ouvrirStockage } from './stockage.mjs';
import { creerVerrou, NOM_CANAL } from './verrou.mjs';
import { creerVerrouProjet } from './verrouWeb.mjs';

export const DELAI_ENREGISTREMENT = 800;
// Emergency copies of unsaved keystrokes, one key per project. The first
// version kept a single copy under CLE_SECOURS alone: it is still read (and
// moved to its own key).
export const CLE_SECOURS = 'steami-editeur.secours.v1';
export const cleSecours = (id) => `${CLE_SECOURS}.${id}`;

function copieValide(brut) {
  return (
    brut &&
    typeof brut.id === 'string' &&
    typeof brut.modifieLe === 'number' &&
    brut.projet?.id === brut.id &&
    Array.isArray(brut.projet.fichiers)
  );
}

// Decides what to do with the emergency copy stored in localStorage once an
// IndexedDB write of `revision` (from `basePrecedente`) is confirmed:
// - 'rien': no copy stored;
// - 'effacer': the confirmed write covers the copy (same or newer revision);
// - 'reancrer': a newer keystroke is still pending from this same base; advance
//   `base` so a crash before the next write adopts it without creating a duplicate;
// - 'conserver': a newer copy from another base stays untouched.
export function reconcilierSecours(copie, { revision, basePrecedente }) {
  if (!copie) return { action: 'rien' };
  if (copie.modifieLe <= revision) return { action: 'effacer' };
  if (typeof copie.base === 'number' && copie.base <= basePrecedente) {
    return { action: 'reancrer', copie: { ...copie, base: revision } };
  }
  return { action: 'conserver' };
}

export function creerControleur({
  ouvrirBase = ouvrirStockage,
  locks = globalThis.navigator?.locks,
  CanalImpl = globalThis.BroadcastChannel,
  secours = stockageDuNavigateur(),
  minuteurs = { set: (f, d) => setTimeout(f, d), clear: (t) => clearTimeout(t) },
  creerProjet = nouveauProjet,
  persistance = () => globalThis.navigator?.storage?.persist?.(),
  fabriqueVerrou = null, // tests: (projetId, surChangement) => { initial, fermer }
  delai = DELAI_ENREGISTREMENT,
  suffixeCopie = '(copie)',
  suffixeRecupere = '(récupéré)',
  delaiSonde = 300, // ms to hear the other tabs when probing a lock without Web Locks
} = {}) {
  let etat = {
    projet: null,
    lectureSeule: false,
    etatEnregistrement: 'chargement',
    nonEnregistre: false,
    info: null,
  };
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
  let enCours = false; // a change of project is under way
  let copieARetirer = null; // { nouvelId, ancienId }: a copy opened as a separate project
  // A notice for the student, published with the next project: { type, nom }.
  let infoEnAttente = null;

  function calculerNonEnregistre() {
    const e = etat.etatEnregistrement;
    if (e === 'enAttente' || e === 'conflit') return true;
    // Without IndexedDB nothing is saved, but nothing typed means nothing to lose.
    if (e === 'erreur') return Boolean(courant) && courant.modifieLe !== connu;
    return false;
  }

  function publier(partie) {
    etat = { ...etat, ...partie };
    etat.nonEnregistre = calculerNonEnregistre();
    for (const f of abonnes) f();
  }

  // --- emergency copies ---

  function lireCle(cle) {
    try {
      const brut = JSON.parse(secours?.getItem(cle));
      return copieValide(brut) ? brut : null;
    } catch {
      return null;
    }
  }

  // The single key of the first version: moved to the key of its project.
  function migrerAncienneCle() {
    try {
      const brut = secours?.getItem(CLE_SECOURS);
      if (brut === null || brut === undefined) return;
      const ancienne = lireCle(CLE_SECOURS);
      if (ancienne) {
        const actuelle = lireCle(cleSecours(ancienne.id));
        if (!actuelle || actuelle.modifieLe < ancienne.modifieLe) {
          secours.setItem(cleSecours(ancienne.id), brut);
        }
      }
      secours.removeItem(CLE_SECOURS);
    } catch {
      // Nothing to do.
    }
  }

  function lireSecours(id) {
    migrerAncienneCle();
    const copie = lireCle(cleSecours(id));
    return copie?.id === id ? copie : null;
  }

  // Every emergency copy, the most recent first.
  function lireToutesCopies() {
    migrerAncienneCle();
    const copies = [];
    try {
      const cles = [];
      for (let i = 0; i < (secours?.length ?? 0); i += 1) {
        const cle = secours.key(i);
        if (cle?.startsWith(`${CLE_SECOURS}.`)) cles.push(cle);
      }
      for (const cle of cles) {
        const copie = lireCle(cle);
        if (copie) copies.push(copie);
      }
    } catch {
      // Nothing to do.
    }
    return copies.sort((a, b) => b.modifieLe - a.modifieLe);
  }

  function ecrireSecours(id, copie) {
    try {
      secours?.setItem(cleSecours(id), JSON.stringify(copie));
    } catch {
      // Nothing to do.
    }
  }

  function effacerSecours(id, jusqua = Infinity) {
    try {
      if (Number.isFinite(jusqua)) {
        const copie = lireSecours(id);
        if (!copie || copie.modifieLe > jusqua) return;
      }
      secours?.removeItem(cleSecours(id));
    } catch {
      // Nothing to do.
    }
  }

  // The base can be written with this copy: it was taken from a base that has
  // not changed since (or from a version of the copy without that note).
  function baseInchangee(copie, modifieLeEnBase) {
    return typeof copie.base !== 'number' || modifieLeEnBase <= copie.base;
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

  // --- writing: ecrire -> confirmer -> nettoyer ---

  // 3. nettoyer: reconciles the emergency copy in localStorage with the
  // revision just confirmed in IndexedDB.
  function nettoyerEcriture(projet, basePrecedente) {
    const decision = reconcilierSecours(lireSecours(projet.id), {
      revision: projet.modifieLe,
      basePrecedente,
    });
    if (decision.action === 'effacer') effacerSecours(projet.id, projet.modifieLe);
    else if (decision.action === 'reancrer') ecrireSecours(projet.id, decision.copie);
    if (copieARetirer?.nouvelId === projet.id) {
      effacerSecours(copieARetirer.ancienId, copieARetirer.modifieLe);
      copieARetirer = null;
    }
  }

  // 2. confirmer: applies the outcome of the IndexedDB write of `instantanee`.
  function confirmerEcriture({ projet, baseAttendue }, resultat) {
    if (!resultat.ok) {
      publier({ etatEnregistrement: 'conflit' });
      return;
    }
    connu = projet.modifieLe;
    nettoyerEcriture(projet, baseAttendue);
    demanderPersistance();
    canal?.postMessage({ type: 'enregistre', projetId: projet.id, modifieLe: projet.modifieLe });
    publier({ etatEnregistrement: courant === projet ? 'enregistre' : 'enAttente' });
  }

  // 1. ecrire: captures the revision to persist and sends it to IndexedDB.
  async function ecrire() {
    if (etat.lectureSeule || !base || !courant || etat.etatEnregistrement === 'conflit') return;
    const instantanee = { projet: courant, baseAttendue: connu };
    if (instantanee.projet.modifieLe === instantanee.baseAttendue) {
      if (etat.etatEnregistrement === 'enAttente') publier({ etatEnregistrement: 'enregistre' });
      return;
    }
    try {
      const resultat = await base.enregistrerSiAJour(instantanee.projet, instantanee.baseAttendue);
      confirmerEcriture(instantanee, resultat);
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

  // Answers false when the change was not taken (loading, read-only, conflict).
  function appliquer(fonction, { immediat }) {
    // Read-only while loading, held by another tab, or in conflict (the editor
    // must be read-only then too: what is typed would not be saved).
    if (
      etat.lectureSeule ||
      !courant ||
      etat.etatEnregistrement === 'chargement' ||
      etat.etatEnregistrement === 'conflit'
    ) {
      return false;
    }
    const suivant = fonction(courant);
    if (suivant === courant) return true;
    courant = suivant;
    minuteurs.clear(minuteur);
    minuteur = null;
    if (!base) {
      publier({ projet: suivant });
      return true;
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
    return true;
  }

  // --- reading back ---

  // The tab may change project during the read: `courant` is then another one, kept.
  async function relire(id, g) {
    const frais = await base?.lire(id);
    if (!frais || g !== generation) return false;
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
        if (await relire(data.projetId, g)) publier({ projet: courant });
      } catch {
        // Keep what is shown.
      }
    };
  }

  // A tab that becomes read-only may have missed a save of the holder: the
  // channel was not open yet (opening), or ignored it (the tab could edit).
  // Take what the base holds when it is newer and nothing waits to be written.
  async function rattraper(g) {
    if (g !== generation || !etat.lectureSeule || !courant || courant.modifieLe !== connu) return;
    const id = courant.id;
    try {
      const frais = await base?.lire(id);
      if (g !== generation || !etat.lectureSeule || courant?.id !== id) return;
      if (!frais || frais.modifieLe <= connu || courant.modifieLe !== connu) return;
      courant = frais;
      connu = frais.modifieLe;
      publier({ projet: courant });
    } catch {
      // Keep what is shown.
    }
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
      await rattraper(g);
      return;
    }
    // The other tab left: take what it saved before allowing edits.
    const id = courant?.id;
    try {
      await relire(id, g);
    } catch {
      // Keep the copy we have.
    }
    if (g !== generation || courant?.id !== id) return;
    // The other tab may have left keystrokes in the emergency copy only.
    // A base that moved on since the copy was taken keeps its version: the copy
    // stays in place and is offered as a separate project at the next load.
    const copie = lireSecours(id);
    const repris = Boolean(copie) && copie.modifieLe > connu && baseInchangee(copie, connu);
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
  function verrouPour(projetId, g, publication, attente = 0) {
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
    let derniere = false;
    const v = creerVerrou({
      projetId,
      CanalImpl,
      surChangement(seule) {
        derniere = seule;
        if (premier) {
          premier = false;
          // A probe waits for the answers of the other tabs: the first state
          // (free) is only what is known before anyone answered.
          if (attente > 0) setTimeout(() => resoudre(derniere), attente);
          else resoudre(seule);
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
      etatEnregistrement: !base ? 'erreur' : enAttente ? 'enAttente' : 'enregistre',
      info: infoEnAttente,
    });
    infoEnAttente = null;
    publie();
    if (enAttente) await sauver();
    if (seule) await rattraper(g);
  }

  // --- changing project ---

  // The project to open, with its emergency copy judged by the same rules as at start.
  async function lireCible(id) {
    const projet = await base.lire(id);
    if (!projet) return null;
    const copie = lireSecours(id);
    if (copie) {
      const d = decider(copie, projet);
      if (d.action === 'effacer') effacerSecours(id, copie.modifieLe);
      else if (d.action === 'adopter') return { projet: copie.projet, connu: projet.modifieLe };
      else {
        const separee = recuperee(copie);
        return {
          projet: separee,
          connu: 0,
          retirer: { nouvelId: separee.id, ancienId: id, modifieLe: copie.modifieLe },
          info: { type: 'copieRecuperee', nom: separee.nom },
        };
      }
    }
    return { projet, connu: projet.modifieLe };
  }

  // The most recent project other than `sauf`, or a new one.
  async function lireRecent(sauf) {
    const autre = (await base.lister()).find((p) => p.id !== sauf);
    if (autre) return (await lireCible(autre.id)) ?? lireRecent(sauf);
    const projet = creerProjet();
    return { projet, connu: 0 };
  }

  function risque() {
    const e = etat.etatEnregistrement;
    return etat.nonEnregistre && (e === 'erreur' || e === 'conflit');
  }

  // `chercher()` reads the project to open ({ projet, connu } or null);
  // `apres()` runs once the lock is freed (a deletion).
  async function basculer({ chercher, apres }, { quitterSansEnregistrer = false } = {}) {
    if (enCours || !courant || etat.etatEnregistrement === 'chargement') return 'occupe';
    enCours = true;
    try {
      const cible = await chercher();
      if (!cible) return 'absent';
      // Includes what was typed while reading. 'chargement' follows at once,
      // with no wait in between: no keystroke slips between the two.
      await sauver();
      if (risque() && !quitterSansEnregistrer) return 'bloque';
      publier({ projet: null, lectureSeule: false, etatEnregistrement: 'chargement', info: null });
      // A deletion happens under the lock of the project, before it is freed.
      await apres?.();
      await verrou?.fermer();
      fermerCanal();
      const g = ++generation;
      connu = base ? cible.connu : cible.projet.modifieLe;
      copieARetirer = cible.retirer ?? null;
      infoEnAttente = cible.info ?? null;
      await ouvrir(cible.projet, g);
      return 'ok';
    } catch (e) {
      // Do not stay on 'chargement' for ever: show what we still have.
      if (etat.etatEnregistrement === 'chargement' && courant) {
        publier({ projet: courant, lectureSeule: false, etatEnregistrement: 'erreur' });
      }
      throw e;
    } finally {
      enCours = false;
    }
  }

  // --- life cycle ---

  // What to do with the emergency copy of a project, given what the base holds
  // now (`enBase`, undefined when the project is not there):
  // - 'effacer': the copy is in the base already (same content or same write),
  //   or it is older and the base did not move since it was taken;
  // - 'adopter': the copy is the newest and the base did not move since;
  // - 'recuperer': the base moved on since the copy was taken and holds
  //   something else: the copy must not overwrite it, whatever its date.
  function decider(copie, enBase) {
    if (!enBase) return { action: 'adopter', connu: 0 };
    if (memeContenu(copie.projet, enBase) || enBase.modifieLe === copie.modifieLe) {
      return { action: 'effacer' };
    }
    if (baseInchangee(copie, enBase.modifieLe)) {
      return copie.modifieLe > enBase.modifieLe
        ? { action: 'adopter', connu: enBase.modifieLe }
        : { action: 'effacer' };
    }
    return { action: 'recuperer' };
  }

  function memeContenu(a, b) {
    return a.nom === b.nom && JSON.stringify(a.fichiers) === JSON.stringify(b.fichiers);
  }

  // The copy as a project of its own: "<nom> (récupéré)", a new id.
  function recuperee(copie) {
    return {
      ...copie.projet,
      id: globalThis.crypto.randomUUID(),
      nom: avecSuffixe(copie.projet.nom, suffixeRecupere),
      modifieLe: Date.now(),
    };
  }

  // What the emergency copies give back, given what the base holds now.
  async function copiesARepartir() {
    const reprises = [];
    for (const copie of lireToutesCopies()) {
      const d = decider(copie, await base.lire(copie.id));
      if (d.action === 'effacer') effacerSecours(copie.id, copie.modifieLe);
      else if (d.action === 'adopter') {
        reprises.push({
          projet: copie.projet,
          connu: d.connu,
          source: copie.id,
          sourceModifieLe: copie.modifieLe,
        });
      } else {
        reprises.push({
          projet: recuperee(copie),
          connu: 0,
          source: copie.id,
          sourceModifieLe: copie.modifieLe,
        });
      }
    }
    return reprises;
  }

  // `lien`: promise of { nom, fichiers } from a share link, or null; it opens a
  // new project and is read before the last one.
  async function demarrer({ lien = null } = {}) {
    const g = ++generation;
    etat = {
      projet: null,
      lectureSeule: false,
      etatEnregistrement: 'chargement',
      nonEnregistre: false,
      info: null,
    };
    for (const f of abonnes) f();
    let depart;
    let partage = null;
    try {
      partage = lien ? await lien.catch(() => null) : null;
      base = await ouvrirBase();
      if (g !== generation) return;
      const liste = await base.lister();
      if (g !== generation) return;
      const reprises = await copiesARepartir();
      if (g !== generation) return;
      const plusRecent = liste.length > 0 ? await base.lire(liste[0].id) : undefined;
      if (g !== generation) return;
      copieARetirer = null;
      let info = null;
      // A copy out of bounds is never opened (it would only give an empty
      // project at every start): it goes to the base with the others.
      const dansLesBornes = reprises.filter((r) => projetAcceptable(r.projet));
      const horsBornes = reprises.filter((r) => !projetAcceptable(r.projet));
      if (horsBornes.length > 0) info = { type: 'copieIgnoree' };
      let autres = [...dansLesBornes, ...horsBornes];
      if (partage) {
        const nom = nomLibre(
          partage.nom,
          liste.map((p) => p.nom),
        );
        depart = { ...creerProjet(), nom, fichiers: partage.fichiers };
        connu = 0;
      } else if (dansLesBornes.length > 0) {
        const [choisie, ...reste] = dansLesBornes;
        autres = [...reste, ...horsBornes];
        depart = choisie.projet;
        connu = choisie.connu;
        if (choisie.projet.id !== choisie.source) {
          copieARetirer = {
            nouvelId: choisie.projet.id,
            ancienId: choisie.source,
            modifieLe: choisie.sourceModifieLe,
          };
          info = { type: 'copieRecuperee', nom: depart.nom };
        }
      } else if (plusRecent) {
        depart = plusRecent;
        connu = plusRecent.modifieLe;
        // Out of bounds for the screen (not for the editor, which keeps its
        // projects within them): it stays in the list, and a new one opens.
        if (!projetAcceptable(depart)) {
          info = { type: 'projetTropGros', nom: plusRecent.nom };
          depart = creerProjet();
          connu = 0;
        }
      } else {
        depart = creerProjet();
        connu = 0;
      }
      // The other copies go to the base now, with the same guard as any write.
      for (const r of autres) {
        try {
          const r2 = await base.enregistrerSiAJour(r.projet, r.connu);
          if (r2.ok) effacerSecours(r.source, r.sourceModifieLe);
        } catch {
          // The copy stays where it is.
        }
      }
      if (g !== generation) return;
      infoEnAttente = info;
    } catch {
      // IndexedDB refused (private mode, quota): work in memory.
      if (g !== generation) return;
      base = null;
      const copie = lireToutesCopies()[0];
      if (partage) {
        courant = { ...creerProjet(), nom: partage.nom, fichiers: partage.fichiers };
        // Held in memory only, and the fragment is gone from the address.
        connu = 0;
      } else {
        courant = copie?.projet ?? creerProjet();
        // A copy is work that only localStorage holds: keep it protected.
        connu = copie ? 0 : courant.modifieLe;
      }
      publier({ projet: courant, lectureSeule: false, etatEnregistrement: 'erreur' });
      return;
    }
    try {
      await ouvrir(depart, g);
    } catch {
      if (g !== generation) return;
      // Opening failed (a project the screen cannot take): start from a new one.
      connu = 0;
      await verrou?.fermer();
      await ouvrir(creerProjet(), g);
    }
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
    ajouterFichier: (nom, contenu) =>
      appliquer((p) => ajouterFichier(p, nom, contenu), { immediat: true }),
    renommerFichier: (a, n) => appliquer((p) => renommerFichier(p, a, n), { immediat: true }),
    supprimerFichier: (nom) => appliquer((p) => supprimerFichier(p, nom), { immediat: true }),
    renommerProjet: (nom) => appliquer((p) => renommerProjet(p, nom), { immediat: true }),
    // The projects saved in this browser, the most recent first.
    async listerProjets() {
      return base ? base.lister() : [];
    },
    // Waits for the pending write, frees the lock, then opens another project:
    // 'ok', 'absent' (unknown id), 'bloque' (see above) or 'occupe'.
    ouvrirProjet(id, options) {
      if (!base) return Promise.resolve('absent');
      if (id === courant?.id && etat.etatEnregistrement !== 'chargement') {
        return Promise.resolve('ok');
      }
      return basculer({ chercher: () => lireCible(id) }, options);
    },
    // A new project (starter program, or the given name and files), opened
    // next to the current one. The name given gets a number when it is taken.
    creerEtOuvrir({ nom, fichiers } = {}, options) {
      return basculer(
        {
          chercher: async () => {
            const p = creerProjet();
            const projet = { ...p, nom: nom ?? p.nom, fichiers: fichiers ?? p.fichiers };
            if (nom !== undefined && base) {
              const liste = await base.lister().catch(() => []);
              // The current project is saved after this: its name may be newer than the base.
              const autres = liste.filter((autre) => autre.id !== courant.id);
              projet.nom = nomLibre(
                nom,
                [...autres, courant].map((autre) => autre.nom),
              );
            }
            return { projet, connu: base ? 0 : projet.modifieLe };
          },
        },
        options,
      );
    },
    // Deletes a project saved in this browser: 'ok', 'verrouille' (open in
    // another tab) or 'occupe'. Deleting the displayed one opens the most
    // recent that remains, or a new project.
    async supprimerProjet(id) {
      if (enCours || !courant || !base) return 'occupe';
      if (id === courant.id) {
        if (etat.lectureSeule) return 'verrouille';
        const r = await basculer(
          {
            chercher: () => lireRecent(id),
            apres: async () => {
              await base.supprimer(id);
              effacerSecours(id);
            },
          },
          { quitterSansEnregistrer: true },
        );
        return r;
      }
      enCours = true;
      // Probe the lock of the project: held elsewhere, it is in use.
      const sonde = verrouPour(id, -1, Promise.resolve(), delaiSonde);
      try {
        if (await sonde.initial) return 'verrouille';
        await base.supprimer(id);
        effacerSecours(id);
        return 'ok';
      } finally {
        await sonde.fermer();
        enCours = false;
      }
    },
    // After a conflict: keep this tab's version as a new project "<nom> (copie)",
    // saved and opened; the other version stays untouched in the base.
    async garderCopie() {
      if (!courant || !base || etat.etatEnregistrement !== 'conflit' || enCours) return;
      enCours = true;
      try {
        minuteurs.clear(minuteur);
        minuteur = null;
        const copie = {
          ...courant,
          id: globalThis.crypto.randomUUID(),
          nom: avecSuffixe(courant.nom, suffixeCopie),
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
      } finally {
        enCours = false;
      }
    },
    // After a conflict: drop this tab's copy and take the saved one. If the
    // project was deleted meanwhile, open the most recent one (or a new one).
    async recharger() {
      if (!courant || !base || enCours) return;
      minuteurs.clear(minuteur);
      minuteur = null;
      const g = generation;
      const relu = await relire(courant.id, g);
      if (g !== generation) return;
      if (relu) {
        publier({ projet: courant, etatEnregistrement: 'enregistre' });
        return;
      }
      await basculer({ chercher: () => lireRecent(courant.id) }, { quitterSansEnregistrer: true });
    },
    // Synchronous: the page is leaving. Keep pending keystrokes in localStorage
    // (an IndexedDB write may not finish), and try the usual write too.
    surDepart() {
      const e = etat.etatEnregistrement;
      // 'chargement': a project is being swapped (garderCopie, ouvrirProjet),
      // `courant` is not the project of the screen yet.
      if (etat.lectureSeule || !courant || e === 'conflit' || e === 'chargement') return;
      if (courant.modifieLe === connu) return;
      // `base`: the modifieLe of the base this copy starts from, so that a
      // base that changed meanwhile is not overwritten when the copy is read.
      ecrireSecours(courant.id, {
        id: courant.id,
        modifieLe: courant.modifieLe,
        base: connu,
        projet: courant,
      });
      sauver();
    },
    surCache() {
      if (minuteur) sauver();
    },
  };
}
