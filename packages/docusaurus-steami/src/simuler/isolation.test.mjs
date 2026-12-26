// Tests de l'isolation d'une page du site, avec de fausses fenêtres.
// Lancer : node --test src/components/Simuler/isolation.test.mjs
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { etatIsolation, preparer as preparerPage, recharger, reprendre } from './isolation.mjs';

const ADRESSE = '/isolation.js';
const PAGE = '/docs/boutons/';

const preparer = (options) => preparerPage({ attente: 200, ...options });

// Un onglet : son stockage survit au rechargement, pas la fenêtre.
function creerOnglet() {
  const contenu = new Map();
  return {
    contenu,
    stockage: {
      getItem: (cle) => contenu.get(cle) ?? null,
      setItem: (cle, valeur) => void contenu.set(cle, String(valeur)),
      removeItem: (cle) => void contenu.delete(cle),
    },
  };
}

// Un service worker qui passe par les états donnés, l'un après l'autre.
function creerServiceWorker(...etats) {
  const suivi = new EventTarget();
  suivi.state = 'installing';
  const avancer = () => {
    if (etats.length === 0) return;
    suivi.state = etats.shift();
    suivi.dispatchEvent(new Event('statechange'));
    setImmediate(avancer);
  };
  setImmediate(avancer);
  return suivi;
}

const installe = () => ({
  installing: creerServiceWorker('installed', 'activating', 'activated'),
});

function creerFenetre({
  onglet = creerOnglet(),
  isolee = false,
  page = PAGE,
  register = async () => installe(),
  ...reste
} = {}) {
  const appels = [];
  const fenetre = {
    appels,
    crossOriginIsolated: isolee,
    location: { pathname: page, reload: () => appels.push('reload') },
    stop: () => appels.push('stop'),
    sessionStorage: onglet.stockage,
    navigator: {
      serviceWorker: {
        register: (adresse) => {
          appels.push(`register ${adresse}`);
          return register();
        },
      },
    },
    ...reste,
  };
  fenetre.self = fenetre;
  fenetre.top = reste.top ?? fenetre;
  return fenetre;
}

function sansStockage(fenetre) {
  Object.defineProperty(fenetre, 'sessionStorage', {
    get() {
      throw new DOMException('refusé', 'SecurityError');
    },
  });
  return fenetre;
}

describe('etatIsolation', () => {
  it('dit que la page est isolée, même dans un cadre', () => {
    assert.equal(etatIsolation(creerFenetre({ isolee: true })), 'isolee');
    assert.equal(etatIsolation(creerFenetre({ isolee: true, top: {} })), 'isolee');
  });

  it('distingue le cadre du refus : la même page marcherait dans un onglet', () => {
    assert.equal(etatIsolation(creerFenetre({ top: {} })), 'cadre');
    assert.equal(etatIsolation(creerFenetre({ top: {}, navigator: {} })), 'cadre');
  });

  it('dit que la page peut être isolée', () => {
    assert.equal(etatIsolation(creerFenetre()), 'a-preparer');
  });

  it('refuse un navigateur sans service worker ou trop ancien', () => {
    assert.equal(etatIsolation(creerFenetre({ navigator: {} })), 'refusee');
    assert.equal(etatIsolation(creerFenetre({ crossOriginIsolated: undefined })), 'refusee');
  });
});

describe('preparer', () => {
  it('enregistre le service worker et attend qu’il soit actif, sans recharger', async () => {
    const registration = installe();
    const fenetre = creerFenetre({ register: async () => registration });
    assert.equal(await preparer({ fenetre }), 'prete');
    assert.ok(['activating', 'activated'].includes(registration.installing.state));
    assert.deepEqual(fenetre.appels, [`register ${ADRESSE}`]);
  });

  it('accepte un service worker déjà actif', async () => {
    const register = async () => ({ active: { state: 'activated' } });
    assert.equal(await preparer({ fenetre: creerFenetre({ register }) }), 'prete');
  });

  it('va chercher la version en ligne, sans s’arrêter à celle que le navigateur a gardée', async () => {
    const registration = {
      active: { state: 'activated' },
      update: async () => Object.assign(registration, installe()),
    };
    const fenetre = creerFenetre({ register: async () => registration });
    assert.equal(await preparer({ fenetre }), 'prete');
    assert.ok(['activating', 'activated'].includes(registration.installing?.state));
  });

  it('se contente du service worker gardé quand la version en ligne ne répond pas', async () => {
    const update = async () => {
      throw new TypeError('réseau');
    };
    const register = async () => ({ active: { state: 'activated' }, update });
    assert.equal(await preparer({ fenetre: creerFenetre({ register }) }), 'prete');
  });

  it('n’attend pas la fin de l’activation, que WebKit retarde jusqu’au rechargement', async () => {
    const register = async () => ({ active: creerServiceWorker('activating') });
    assert.equal(await preparer({ fenetre: creerFenetre({ register }) }), 'prete');
  });

  it('dit un refus du navigateur', async () => {
    for (const nom of ['SecurityError', 'NotSupportedError']) {
      const register = async () => {
        throw new DOMException('refusé', nom);
      };
      assert.equal(await preparer({ fenetre: creerFenetre({ register }) }), 'refusee', nom);
    }
  });

  it('ne prend pas un réseau lent ou coupé pour un refus', async () => {
    const cas = {
      'réseau coupé': async () => {
        throw new TypeError('Failed to register');
      },
      'enregistrement sans réponse': () => new Promise(() => {}),
      'installation sans fin': async () => ({ installing: creerServiceWorker('installed') }),
      'installation manquée': async () => ({ installing: creerServiceWorker('redundant') }),
    };
    for (const [nom, register] of Object.entries(cas)) {
      const fenetre = creerFenetre({ register });
      assert.equal(await preparer({ fenetre, attente: 20 }), 'chargement', nom);
    }
  });

  it('n’attend pas longtemps la version en ligne quand le navigateur en a déjà une', async () => {
    const update = () => new Promise(() => {});
    const register = async () => ({ active: { state: 'activated' }, update });
    const fenetre = creerFenetre({ register });
    assert.equal(await preparer({ fenetre, attenteVersion: 20 }), 'prete');
  });

  it('n’enregistre rien quand cela ne servirait pas', async () => {
    const cas = {
      cadre: creerFenetre({ top: {} }),
      'navigateur trop ancien': creerFenetre({ crossOriginIsolated: undefined }),
      'stockage refusé': sansStockage(creerFenetre()),
    };
    for (const [nom, fenetre] of Object.entries(cas)) {
      assert.equal(await preparer({ fenetre }), 'refusee', nom);
      assert.deepEqual(fenetre.appels, [], nom);
    }
  });

  it('ne fait rien sur une page déjà isolée', async () => {
    const fenetre = creerFenetre({ isolee: true });
    assert.equal(await preparer({ fenetre }), 'prete');
    assert.deepEqual(fenetre.appels, []);
  });
});

describe('recharger, puis reprendre', () => {
  // Le rechargement qui a lieu : la fenêtre d'avant disparaît pendant l'attente.
  function cliquer(fenetre, demo = 'boutons', haut = 120.5) {
    recharger({ fenetre, demo, haut, attente: 5 });
    return fenetre;
  }

  it('retrouve la démo et sa hauteur, une seule fois', () => {
    const onglet = creerOnglet();
    assert.deepEqual(cliquer(creerFenetre({ onglet })).appels, ['reload']);
    const apres = creerFenetre({ onglet, isolee: true });
    assert.deepEqual(reprendre({ fenetre: apres, demo: 'boutons' }), { haut: 120.5, isolee: true });
    assert.equal(onglet.contenu.size, 0);
    assert.equal(reprendre({ fenetre: apres, demo: 'boutons' }), null);
  });

  it('dit que le rechargement n’a rien changé, sans recharger encore', () => {
    const onglet = creerOnglet();
    cliquer(creerFenetre({ onglet }));
    const apres = creerFenetre({ onglet });
    assert.deepEqual(reprendre({ fenetre: apres, demo: 'boutons' }), {
      haut: 120.5,
      isolee: false,
    });
    assert.deepEqual(apres.appels, []);
    assert.equal(onglet.contenu.size, 0);
  });

  it('laisse la marque à la démo qui l’a posée, quand la page en a deux', () => {
    const onglet = creerOnglet();
    cliquer(creerFenetre({ onglet }), 'dino');
    const fenetre = creerFenetre({ onglet, isolee: true });
    assert.equal(reprendre({ fenetre, demo: 'boutons' }), null);
    assert.equal(reprendre({ fenetre, demo: 'dino' })?.haut, 120.5);
  });

  it('oublie la marque d’une autre page', () => {
    const onglet = creerOnglet();
    cliquer(creerFenetre({ onglet }));
    const ailleurs = creerFenetre({ onglet, isolee: true, page: '/docs/autre' });
    assert.equal(reprendre({ fenetre: ailleurs, demo: 'boutons' }), null);
    assert.equal(onglet.contenu.size, 0);
  });

  it('reconnaît la page avec ou sans barre finale', () => {
    const onglet = creerOnglet();
    cliquer(creerFenetre({ onglet, page: '/docs/boutons' }));
    assert.ok(reprendre({ fenetre: creerFenetre({ onglet, isolee: true }), demo: 'boutons' }));
  });

  it('ne reprend rien après une simple actualisation', () => {
    assert.equal(reprendre({ fenetre: creerFenetre({ isolee: true }), demo: 'boutons' }), null);
  });

  it('ne recharge pas si la marque ne peut pas être gardée', async () => {
    const muet = creerFenetre();
    muet.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
    for (const fenetre of [muet, sansStockage(creerFenetre())]) {
      assert.equal(await recharger({ fenetre, demo: 'boutons', haut: 0 }), false);
      assert.deepEqual(fenetre.appels, []);
      assert.equal(reprendre({ fenetre, demo: 'boutons' }), null);
    }
  });

  it('abandonne un rechargement qui n’a pas lieu, sans laisser de marque', async () => {
    const onglet = creerOnglet();
    const fenetre = creerFenetre({ onglet });
    assert.equal(await recharger({ fenetre, demo: 'boutons', haut: 0, attente: 5 }), false);
    assert.deepEqual(fenetre.appels, ['reload', 'stop']);
    assert.equal(onglet.contenu.size, 0);
  });

  it('ignore et efface une marque illisible', () => {
    const onglet = creerOnglet();
    cliquer(creerFenetre({ onglet }));
    for (const valeur of ['{', 'null', '3', '{}']) {
      const [cle] = [...onglet.contenu.keys(), 'steami-simuler'];
      onglet.contenu.set(cle, valeur);
      const fenetre = creerFenetre({ onglet });
      assert.equal(reprendre({ fenetre, demo: 'boutons' }), null, valeur);
      assert.equal(onglet.contenu.size, 0, valeur);
    }
  });
});
