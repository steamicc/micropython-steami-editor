// Ce qui se passe après un clic sur « Simuler ». Sans React ; index.jsx l'affiche.
//
// Une seule démo dans la page : { id, phase }, id étant celui du bloc.
//   'preparation' : le service worker s'installe, puis la page se recharge ;
//   'ouverte'     : le cadre est là ; `haut`, au retour d'un rechargement, est la place du bloc ;
//   'probleme'    : `probleme` vaut 'carte' (une carte est connectée), 'cadre' (site affiché dans
//                   un autre), 'refusee' (par le navigateur) ou 'chargement' (rien n'est
//                   arrivé, ou pas à temps).
// Recharger la page couperait la carte : `blocage()`, donné par le bloc, rend 'carte' quand une
// carte est connectée, 'occupee' pendant une installation, null sinon. Il est relu juste avant.
import * as isolationDeLaPage from './isolation.mjs';

export const FERMEE = Object.freeze({});

// recharger() rend la main bien plus vite quand il n'a pas essayé.
const RECHARGEMENT_ESSAYE_MS = 1000;

export function creerSimulations({
  isolation = isolationDeLaPage,
  maintenant = () => performance.now(),
} = {}) {
  let etat = FERMEE;
  const abonnes = new Set();
  const changer = (suivant) => {
    etat = suivant;
    abonnes.forEach((fn) => fn());
  };
  const signaler = (id, probleme) => changer({ id, phase: 'probleme', probleme });

  // haut() : la position du bloc dans la fenêtre.
  async function preparerEtRecharger({ id, blocage, haut }) {
    const essai = { id, phase: 'preparation' };
    changer(essai);
    const pret = await isolation.preparer();
    if (etat !== essai) return; // fermée, ou une autre démo demandée
    const retenu = blocage();
    if (retenu === 'occupee') changer(FERMEE);
    else if (retenu) signaler(id, retenu);
    else if (pret !== 'prete') signaler(id, pret);
    if (etat !== essai) return;
    const debut = maintenant();
    await isolation.recharger({ demo: id, haut: haut() });
    if (etat !== essai) return;
    const essaye = maintenant() - debut > RECHARGEMENT_ESSAYE_MS;
    signaler(id, essaye ? 'chargement' : 'refusee');
  }

  // Vrai si la carte n'empêche rien ; sinon, le dit.
  function carteLibre({ id, blocage }) {
    const retenu = blocage();
    if (retenu && retenu !== 'occupee') signaler(id, retenu);
    return !retenu;
  }

  return {
    get etat() {
      return etat;
    },
    abonner(fn) {
      abonnes.add(fn);
      return () => abonnes.delete(fn);
    },
    async demander(demande) {
      const { id } = demande;
      if (etat.id === id && etat.phase === 'preparation') return;
      if (!carteLibre(demande)) return;
      const isolement = isolation.etatIsolation();
      if (isolement === 'isolee') changer({ id, phase: 'ouverte' });
      else if (isolement === 'a-preparer') await preparerEtRecharger(demande);
      else signaler(id, isolement);
    },
    // Toute la page du site, et pas seulement le cadre : ouverte depuis la veille, elle demanderait
    // une version de la démo qui n'est plus en ligne.
    async reessayer(demande) {
      if (carteLibre(demande)) await preparerEtRecharger(demande);
    },
    arriver(id) {
      const retour = isolation.reprendre({ demo: id });
      if (!retour) return;
      if (retour.isolee) changer({ id, phase: 'ouverte', haut: retour.haut });
      else signaler(id, 'refusee');
    },
    // code : celui de la page de démo (cadre.mjs).
    echouer(id, code) {
      if (etat.id !== id || etat.phase !== 'ouverte') return;
      signaler(id, code === 'isolation' ? 'refusee' : 'chargement');
    },
    // Sans id : quelle que soit la démo.
    fermer(id = etat.id) {
      if (etat !== FERMEE && etat.id === id) changer(FERMEE);
    },
  };
}
