// Tests du déroulement de la pile radio (pile-radio.mjs), repris du wiki STeaMi
// (src/components/PileRadio/deroulement.test.mjs et etat.test.mjs), avec une
// carte et un operator simulés : aucun navigateur, aucune carte, aucune vraie
// attente. Les textes sont ceux de l'hôte de référence (LIBELLES_WIKI) : les
// tests repris vérifient ainsi le texte que le wiki affiche aujourd'hui.
// Lancer : node --test packages/board-connection/src/pile-radio.test.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it, test } from 'node:test';

import * as module from './pile-radio.mjs';
import {
  DELAIS_PILE,
  ETAT_INITIAL_PILE,
  LIBELLES_PILE,
  TEXTES_PILE,
  creerParcoursPile,
  estOccupee,
  lirePileEpinglee,
  textesPile,
} from './pile-radio.mjs';
import { texteErreurFus } from './pile-radio-logique.mjs';
import { ErreurDelaiOperateur, ErreurFus } from './pile-radio-operateur.mjs';
import { ErreurLecteur, MESSAGE_SANS_CARTE } from './carte-logique.mjs';

// Libellés du wiki STeaMi (bouton « Vérifier la pile radio » sous les exemples
// BLE) : avec eux, chaque texte doit rester celui que le wiki affiche.
const LIBELLE_RENVOI = 'la page « Pile radio Bluetooth », section « Installer la pile »';
const LIBELLES_WIKI = Object.freeze({
  action: 'Vérifier la pile radio',
  renvoi: LIBELLE_RENVOI,
  site: 'le wiki',
  televerser: 'téléverser',
  programme: "l'exemple",
});
const {
  TEXTE_ANNULE,
  TEXTE_CARTE_PERDUE_PILE,
  TEXTE_CONFIRMATION_VERIFICATION,
  TEXTE_EMPREINTE_PILE,
  TEXTE_FUS_OCCUPE,
  TEXTE_FUS_TRAVAILLE,
  TEXTE_INSTALLATION_ANNULEE,
  TEXTE_MICROPYTHON_OCCUPE,
  TEXTE_OPERATEUR_MUET,
  TEXTE_PILE_ABSENTE_APRES,
  TEXTE_PILE_ARRETEE,
  TEXTE_PILE_PEUT_ETRE_ARRETEE,
  TEXTE_PILE_PEUT_ETRE_EFFACEE,
  TEXTE_RELANCE_RATEE,
  TEXTE_SANS_REPONSE,
  TEXTE_TELECHARGEMENT_PILE,
  texteAutrePile,
} = textesPile(LIBELLES_WIKI);

const ID = 'BLE/BleBeacon';
const URLS = {
  operateur: '/pile-radio/operateur.hex',
  installation: '/pile-radio/installation.hex',
  index: '/pile-radio/index.json',
  daplink: '/daplink/firmware.json',
};
const HEX_INSTALLATION = ':020000040800F2\n';
const sha256 = (texte) => createHash('sha256').update(texte).digest('hex');
// sha256Installation : empreinte de installation.hex, écrite au prebuild
// (scripts/fetch-firmwares.sh).
const INDEX = {
  release: 'v1.3',
  pile: 'BLE HCI Layer',
  version: '1.20.0',
  secteurs: 20,
  sha256Installation: sha256(HEX_INSTALLATION),
};
const DAPLINK_EPINGLE = { release: '2026-11-25.3', numero: 3, date: 20261125 };

// Réponses relevées sur la V1c (conception, Résultats de l'essai préalable).
const VERSION_PILE_EN_MARCHE = {
  command: 'Version',
  status: 0,
  fus_version: 0,
  copro_fw_version: '1.20.0',
  ws_version: 118292500,
};
const VERSION_FUS = {
  command: 'Version',
  status: 0,
  fus_version: 0x01020000,
  copro_fw_version: '1.20.0',
  ws_version: 0x01140002,
};
const STATUS_REPOS = {
  command: 'Status',
  status: 0,
  last_fus_status: 0,
  last_ws_status: 0,
  current_ws: 1,
};
// Sans pile : la réponse vient du FUS, sans version de pile.
const VERSION_SANS_PILE = { ...VERSION_FUS, copro_fw_version: '0.0.0', ws_version: 0 };

// Faux operator : chaque méthode note son nom dans le journal commun et rend
// (ou lève) la réponse suivante de sa file ; une file vide rend sa dernière
// réponse.
function fauxOperateur(journal, files) {
  const suivante = (nom) => {
    const file = files[nom] ?? [];
    const reponse = file.length > 1 ? file.shift() : file[0];
    if (reponse instanceof Error) throw reponse;
    return typeof reponse === 'function' ? reponse() : reponse;
  };
  const creations = [];
  const creer = (liaison) => {
    creations.push(liaison);
    return {
      async version() {
        journal.push('VERSION');
        return suivante('version');
      },
      async statusDouble() {
        journal.push('STATUS');
        return suivante('status');
      },
      async supprimer() {
        journal.push('DELETE');
        return suivante('supprimer') ?? { command: 'Delete', status: 0 };
      },
      async relancer() {
        journal.push('START');
        if (files.relancer) return suivante('relancer');
      },
      async upgrade({ surLigne }) {
        journal.push('UPGRADE');
        const reponse = suivante('upgrade') ?? { command: 'Upgrade', status: 0 };
        surLigne(reponse);
        return reponse;
      },
    };
  };
  creer.creations = creations;
  return creer;
}

// Fausse carte : flasherFirmware note l'url ; `flash(url)` décide de l'issue.
// Le .hex d'installation s'écrit avec les octets lus avant DELETE
// (flasherDonnees, noté comme « flash » de son url, octets gardés dans
// `donnees`) : le relire par son url après DELETE est une faute.
function fausseCarte(journal, { daplink = { numero: 3, date: 20261125 }, flash } = {}) {
  const carte = {
    etat: { connectee: true, occupee: false },
    donnees: null,
    async flasherFirmware(id, url) {
      if (url === URLS.installation) {
        journal.push('ERREUR : .hex d installation relu par son url');
        return false;
      }
      journal.push(`flash ${url}`);
      return flash ? flash(url, carte) : true;
    },
    async flasherDonnees(id, donnees) {
      journal.push(`flash ${URLS.installation}`);
      carte.donnees = donnees;
      return flash ? flash(URLS.installation, carte) : true;
    },
    async lireVersionDaplink() {
      journal.push('daplink');
      return daplink;
    },
    ecrireSerie: async () => {},
    ecouterSerie: () => () => {},
  };
  return carte;
}

function fauxRecuperer(
  donnees = {
    [URLS.index]: INDEX,
    [URLS.daplink]: DAPLINK_EPINGLE,
    [URLS.installation]: HEX_INSTALLATION,
  },
) {
  return async (url) => {
    if (!(url in donnees)) return { ok: false, status: 404, json: async () => null };
    return {
      ok: true,
      status: 200,
      json: async () => donnees[url],
      arrayBuffer: async () => new TextEncoder().encode(String(donnees[url])).buffer,
    };
  };
}

// Prépare un parcours et ses dépendances. Les attentes sont notées sans
// dormir : `attentes` garde chaque durée demandée.
function preparer({
  operateur = {},
  carte: optionsCarte,
  recuperer,
  forcer = false,
  empreinte,
  automatique,
  libelles = LIBELLES_WIKI,
} = {}) {
  const journal = [];
  const attentes = [];
  const carte = fausseCarte(journal, optionsCarte);
  const creerOperateur = fauxOperateur(journal, {
    version: [VERSION_PILE_EN_MARCHE, VERSION_FUS],
    status: [STATUS_REPOS],
    ...operateur,
  });
  const parcours = creerParcoursPile();
  const etats = [];
  parcours.abonner((etat) => etats.push(etat));
  // Seul le téléchargement du .hex d'installation est noté au journal.
  const source = recuperer ?? fauxRecuperer();
  const deps = {
    carte,
    urls: URLS,
    recuperer: (url, options) => {
      if (url === URLS.installation) journal.push(`get ${url}`);
      return source(url, options);
    },
    attendre: async (ms) => {
      attentes.push(ms);
    },
    creerOperateur,
    forcer,
    libelles,
    ...(automatique === undefined ? {} : { automatique }),
    ...(empreinte ? { empreinte } : {}),
  };
  return { journal, attentes, carte, creerOperateur, parcours, etats, deps };
}

// Attend que le parcours arrive à l'étape donnée.
function etape(parcours, nom) {
  return new Promise((resoudre) => {
    if (parcours.etat.etape === nom) return resoudre(parcours.etat);
    const retirer = parcours.abonner((etat) => {
      if (etat.etape !== nom) return;
      retirer();
      resoudre(etat);
    });
  });
}

// Lance la vérification et répond « Continuer » à la première confirmation.
async function verifierConfirme(p) {
  const fin = p.parcours.verifier(ID, p.deps);
  await etape(p.parcours, 'confirmation-verification');
  assert.equal(p.parcours.confirmer('continuer'), true);
  return fin;
}

const sansPile = { version: [VERSION_SANS_PILE, VERSION_SANS_PILE] };
const apres = (journal, mot) => journal.slice(journal.indexOf(mot) + 1);

describe('confirmation de la vérification', () => {
  it('rien n est flashé sans « Continuer »', async () => {
    const p = preparer();
    const fin = p.parcours.verifier(ID, p.deps);
    const etat = await etape(p.parcours, 'confirmation-verification');
    assert.equal(etat.id, ID);
    assert.equal(etat.encart.type, 'confirmation-verification');
    assert.equal(etat.encart.donnees.texte, TEXTE_CONFIRMATION_VERIFICATION);
    assert.equal(estOccupee(etat), false);
    assert.deepEqual(p.journal, []);
    p.parcours.annuler();
    assert.deepEqual(await fin, { fin: 'annule' });
    assert.deepEqual(p.journal, []);
    assert.equal(p.parcours.etat.etape, 'repos');
    assert.equal(p.parcours.etat.encart, null);
  });

  it('un autre choix que « Continuer » annule aussi', async () => {
    const p = preparer();
    const fin = p.parcours.verifier(ID, p.deps);
    await etape(p.parcours, 'confirmation-verification');
    p.parcours.confirmer('annuler');
    assert.deepEqual(await fin, { fin: 'annule' });
    assert.deepEqual(p.journal, []);
  });

  it('le texte annonce l effacement de toute la mémoire du programme, pas de la pile', () => {
    assert.match(TEXTE_CONFIRMATION_VERIFICATION, /toute/);
    assert.match(TEXTE_CONFIRMATION_VERIFICATION, /MicroPython et ses fichiers/);
    assert.match(TEXTE_CONFIRMATION_VERIFICATION, /pile radio n'est pas touchée/);
  });

  it('confirmer sans question en attente ne fait rien', () => {
    assert.equal(creerParcoursPile().confirmer('continuer'), false);
  });
});

describe('lectures', () => {
  it('flashe l operator, attend son démarrage, puis VERSION, double STATUS, VERSION', async () => {
    const p = preparer();
    await verifierConfirme(p);
    assert.deepEqual(p.journal, [
      'daplink',
      `flash ${URLS.operateur}`,
      'VERSION',
      'STATUS',
      'VERSION',
      'START',
    ]);
    assert.equal(p.attentes[0], DELAIS_PILE.demarrageOperateur);
    assert.equal(DELAIS_PILE.demarrageOperateur, 2000);
  });

  it('passe DELAIS_PILE à l operator, branché sur la liaison série de la carte', async () => {
    const p = preparer();
    await verifierConfirme(p);
    const [liaison] = p.creerOperateur.creations;
    assert.equal(liaison.ecrire, p.carte.ecrireSerie);
    assert.equal(liaison.ecouter, p.carte.ecouterSerie);
    assert.equal(liaison.delais.apresCommande, 1000);
    assert.equal(liaison.delais.avantUpgrade, 5000);
    assert.equal(liaison.delais.ligneUpgrade, 10000);
  });

  it('pile à jour : START, étape a-jour, rien d installé', async () => {
    const p = preparer();
    assert.deepEqual(await verifierConfirme(p), { fin: 'a-jour' });
    const etat = p.parcours.etat;
    assert.equal(etat.etape, 'a-jour');
    assert.equal(p.journal.at(-1), 'START');
    assert.ok(!p.journal.includes('DELETE'));
    assert.ok(!p.journal.includes(`flash ${URLS.installation}`));
    assert.deepEqual(etat.versions.pile, { version: '1.20.0', secteurs: 20 });
    assert.deepEqual(etat.versions.fus, { majeur: 1, mineur: 2, sous: 0 });
    assert.equal(etat.versions.epinglee.version, '1.20.0');
    assert.match(etat.message, /à jour/);
    assert.match(etat.message, /[Tt]éléverser l'exemple/);
  });

  it('indicateur forcer : la pile à jour donne une proposition', async () => {
    const p = preparer({ forcer: true });
    const fin = verifierConfirme(p);
    const etat = await etape(p.parcours, 'proposition');
    assert.equal(etat.encart.type, 'proposition');
    assert.equal(etat.encart.donnees.decision, 'a-jour');
    p.parcours.annuler();
    await fin;
  });

  it('une pile plus récente est proposée comme telle', async () => {
    const p = preparer({
      operateur: {
        version: [{ ...VERSION_PILE_EN_MARCHE, copro_fw_version: '1.21.0' }, VERSION_FUS],
      },
    });
    const fin = verifierConfirme(p);
    const etat = await etape(p.parcours, 'proposition');
    assert.equal(etat.encart.donnees.decision, 'plus-recente');
    assert.equal(etat.encart.donnees.trouvee, '1.21.0');
    assert.equal(etat.encart.donnees.epinglee, '1.20.0');
    p.parcours.confirmer('annuler');
    await fin;
  });

  it('index.json illisible : erreur, rien n est flashé', async () => {
    const p = preparer({ recuperer: fauxRecuperer({}) });
    assert.deepEqual(await verifierConfirme(p), { fin: 'erreur', raison: 'epinglage-illisible' });
    assert.equal(p.parcours.etat.etape, 'erreur');
    assert.ok(p.parcours.etat.erreur);
    assert.ok(!p.journal.some((l) => l.startsWith('flash')));
  });

  it('flash de l operator raté : erreur, aucune commande envoyée', async () => {
    const p = preparer({ carte: { flash: () => false } });
    assert.deepEqual(await verifierConfirme(p), { fin: 'erreur', raison: 'echec-operateur' });
    assert.deepEqual(p.journal, ['daplink', `flash ${URLS.operateur}`]);
    assert.ok(p.parcours.etat.erreur);
  });

  it('erreur de liaison série avant tout STATUS : pas de START', async () => {
    const p = preparer({ operateur: { version: [new ErreurDelaiOperateur('VERSION')] } });
    assert.deepEqual(await verifierConfirme(p), { fin: 'erreur', raison: 'operateur-muet' });
    assert.ok(!p.journal.includes('START'));
    assert.ok(!p.journal.includes('STATUS'));
  });
});

describe('pile restée arrêtée', () => {
  // Un parcours interrompu après STATUS (onglet fermé pendant une question)
  // laisse la pile arrêtée : le premier VERSION répond depuis le FUS.
  it('premier VERSION depuis le FUS : STATUS, START, attente, nouvelle lecture, puis la suite', async () => {
    const p = preparer({
      operateur: { version: [VERSION_FUS, VERSION_PILE_EN_MARCHE, VERSION_FUS] },
    });
    assert.deepEqual(await verifierConfirme(p), { fin: 'a-jour' });
    assert.deepEqual(p.journal, [
      'daplink',
      `flash ${URLS.operateur}`,
      'VERSION',
      'STATUS',
      'START',
      'VERSION',
      'STATUS',
      'VERSION',
      'START',
    ]);
    assert.deepEqual(p.attentes, [DELAIS_PILE.demarrageOperateur, DELAIS_PILE.relancePile]);
    assert.equal(DELAIS_PILE.relancePile, 2000);
    // La pile est lue sur la réponse « pile en marche », pas sur celle du FUS.
    assert.deepEqual(p.parcours.etat.versions.pile, { version: '1.20.0', secteurs: 20 });
  });

  it('second VERSION encore depuis le FUS : renvoi vers EasyFlash, rien n est proposé', async () => {
    const p = preparer({ operateur: { version: [VERSION_FUS, VERSION_FUS] } });
    const vues = new Set();
    p.parcours.abonner((etat) => vues.add(etat.etape));
    assert.deepEqual(await verifierConfirme(p), { fin: 'pile-arretee' });
    assert.deepEqual(p.journal, [
      'daplink',
      `flash ${URLS.operateur}`,
      'VERSION',
      'STATUS',
      'START',
      'VERSION',
    ]);
    assert.equal(p.parcours.etat.etape, 'erreur');
    assert.equal(p.parcours.etat.erreur, TEXTE_PILE_ARRETEE);
    // Une réinitialisation ne relance pas la pile et une nouvelle vérification
    // refait le même chemin : ni Reset ni nouvel essai, renvoi vers EasyFlash.
    assert.doesNotMatch(TEXTE_PILE_ARRETEE, /reset/i);
    assert.doesNotMatch(TEXTE_PILE_ARRETEE, /Vérifier la pile radio/);
    assert.match(TEXTE_PILE_ARRETEE, /EasyFlash/);
    assert.ok(!vues.has('proposition'));
    assert.ok(!vues.has('daplink'));
  });

  it('délai de relance injectable', async () => {
    const p = preparer({
      operateur: { version: [VERSION_FUS, VERSION_PILE_EN_MARCHE, VERSION_FUS] },
    });
    p.deps.delais = { relancePile: 5 };
    await verifierConfirme(p);
    assert.deepEqual(p.attentes, [DELAIS_PILE.demarrageOperateur, 5]);
  });

  it('pile arrêtée et FUS déjà au travail : ni START ni proposition', async () => {
    const p = preparer({
      operateur: {
        version: [VERSION_FUS, VERSION_PILE_EN_MARCHE],
        status: [{ ...STATUS_REPOS, status: 0x10 }],
      },
    });
    assert.deepEqual(await verifierConfirme(p), { fin: 'fus-occupe' });
    assert.deepEqual(p.journal.slice(2), ['VERSION', 'STATUS']);
    assert.equal(p.parcours.etat.erreur, TEXTE_FUS_OCCUPE);
  });

  it('sans pile, le FUS répond : rien à relancer, l installation est proposée', async () => {
    const p = preparer({ operateur: sansPile });
    const fin = verifierConfirme(p);
    const etat = await etape(p.parcours, 'proposition');
    assert.equal(etat.encart.donnees.decision, 'absente');
    assert.deepEqual(p.journal.slice(2), ['VERSION', 'STATUS', 'VERSION']);
    p.parcours.annuler();
    await fin;
  });

  it('annuler() pendant l attente de la relance : arrêt, rien de plus n est envoyé', async () => {
    const p = preparer({ operateur: { version: [VERSION_FUS, VERSION_PILE_EN_MARCHE] } });
    p.deps.delais = { relancePile: 7 };
    p.deps.attendre = async (ms) => {
      p.attentes.push(ms);
      if (ms === 7) p.parcours.annuler();
    };
    assert.deepEqual(await verifierConfirme(p), { fin: 'annule' });
    // START déjà envoyé : pas de second.
    assert.deepEqual(p.journal.slice(2), ['VERSION', 'STATUS', 'START']);
    assert.equal(p.parcours.etat.etape, 'repos');
  });
});

describe('FUS', () => {
  // Refus du FUS : lectures, puis START ; ni DELETE, ni UPGRADE, ni
  // téléchargement ou écriture de la pile.
  const LECTURES_PUIS_START = [
    'daplink',
    `flash ${URLS.operateur}`,
    'VERSION',
    'STATUS',
    'VERSION',
    'START',
  ];
  const fusRefuse = async (premiere, fus_version) => {
    const p = preparer({ operateur: { version: [premiere, { ...premiere, fus_version }] } });
    assert.deepEqual(await verifierConfirme(p), { fin: 'fus' });
    assert.equal(p.parcours.etat.etape, 'erreur');
    assert.deepEqual(p.journal, LECTURES_PUIS_START);
    assert.equal(p.carte.donnees, null);
    return p.parcours.etat;
  };
  const versionFus = { ...VERSION_SANS_PILE, fus_version: 0x01020000 };

  it('FUS 0.5 : renvoi vers DapLink-EasyFlash, qui le met à jour ; rien d effacé ni envoyé', async () => {
    const etat = await fusRefuse(versionFus, 0x00050300);
    assert.deepEqual(etat.versions.fus, { majeur: 0, mineur: 5, sous: 3 });
    assert.match(etat.erreur, /version 0\.5\.3/);
    assert.match(etat.erreur, /trop ancien/);
    assert.match(etat.erreur, /met d'abord le FUS à jour vers la version 1\.2\.0/);
    assert.ok(etat.erreur.includes(LIBELLE_RENVOI), etat.erreur);
    assert.doesNotMatch(etat.erreur, /refuse aussi/);
    assert.doesNotMatch(etat.erreur, /de côté/);
  });

  it('FUS 1.1 : renvoi vers DapLink-EasyFlash, qui le met à jour ; rien d effacé ni envoyé', async () => {
    const etat = await fusRefuse(versionFus, 0x01010000);
    assert.deepEqual(etat.versions.fus, { majeur: 1, mineur: 1, sous: 0 });
    assert.match(etat.erreur, /version 1\.1\.0/);
    assert.match(etat.erreur, /trop ancien/);
    assert.match(etat.erreur, /met d'abord le FUS à jour vers la version 1\.2\.0/);
    assert.ok(etat.erreur.includes(LIBELLE_RENVOI), etat.erreur);
    assert.doesNotMatch(etat.erreur, /de côté/);
  });

  it('FUS 0.0.0 : DapLink-EasyFlash v1.4.1 le refuse aussi, carte de côté ; rien d effacé ni envoyé', async () => {
    const etat = await fusRefuse(VERSION_PILE_EN_MARCHE, 0);
    assert.deepEqual(etat.versions.fus, { majeur: 0, mineur: 0, sous: 0 });
    assert.match(etat.erreur, /version 0\.0\.0/);
    assert.match(etat.erreur, /n'est pas reconnu/);
    assert.match(etat.erreur, /DapLink-EasyFlash v1\.4\.1 le refuse aussi/);
    assert.match(etat.erreur, /mettre la carte de côté/);
    assert.match(etat.erreur, /pile radio n'a pas été effacée/);
    assert.ok(!etat.erreur.includes(LIBELLE_RENVOI), etat.erreur);
    assert.doesNotMatch(etat.erreur, /STM32CubeProgrammer/);
  });

  it('FUS 0.4 : traité comme 0.0.0, pas comme 0.5', async () => {
    const etat = await fusRefuse(versionFus, 0x00040000);
    assert.match(etat.erreur, /version 0\.4\.0/);
    assert.match(etat.erreur, /DapLink-EasyFlash v1\.4\.1 le refuse aussi/);
    assert.ok(!etat.erreur.includes(LIBELLE_RENVOI), etat.erreur);
  });

  it('FUS 2.0 : DapLink-EasyFlash v1.4.1 le refuse aussi, carte de côté ; rien d effacé ni envoyé', async () => {
    const etat = await fusRefuse(VERSION_PILE_EN_MARCHE, 0x02000000);
    assert.deepEqual(etat.versions.fus, { majeur: 2, mineur: 0, sous: 0 });
    assert.match(etat.erreur, /version 2\.0\.0/);
    assert.match(etat.erreur, /plus récent/);
    assert.match(etat.erreur, /DapLink-EasyFlash v1\.4\.1 le refuse aussi/);
    assert.match(etat.erreur, /STM32CubeProgrammer par USB/);
    assert.match(etat.erreur, /mettre la carte de côté/);
    assert.match(etat.erreur, /pile radio n'a pas été effacée/);
    assert.ok(!etat.erreur.includes(LIBELLE_RENVOI), etat.erreur);
  });

  it('FUS déjà au travail à la lecture : rien n est proposé', async () => {
    const p = preparer({
      operateur: { ...sansPile, status: [{ ...STATUS_REPOS, status: 0x10 }] },
    });
    assert.deepEqual(await verifierConfirme(p), { fin: 'fus-occupe' });
    assert.equal(p.parcours.etat.etape, 'erreur');
    assert.equal(p.parcours.etat.erreur, TEXTE_FUS_OCCUPE);
    assert.ok(!p.journal.includes('DELETE'));
    assert.ok(!p.journal.includes('START'));
  });
});

describe('fins de parcours avant DELETE', () => {
  it('proposition puis annuler() : START, retour au repos', async () => {
    const p = preparer({ operateur: sansPile });
    const fin = verifierConfirme(p);
    const etat = await etape(p.parcours, 'proposition');
    assert.equal(etat.encart.donnees.decision, 'absente');
    assert.equal(etat.encart.donnees.trouvee, null);
    assert.equal(estOccupee(etat), true);
    p.parcours.annuler();
    assert.deepEqual(await fin, { fin: 'annule' });
    assert.equal(p.journal.at(-1), 'START');
    assert.ok(!p.journal.includes('DELETE'));
    assert.equal(p.parcours.etat.etape, 'repos');
    assert.equal(p.parcours.etat.encart, null);
    assert.equal(p.parcours.etat.message, TEXTE_INSTALLATION_ANNULEE);
  });

  it('proposition, bouton « Annuler » : aucune installation, pas « Vérification arrêtée »', async () => {
    const p = preparer({ operateur: sansPile });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('annuler');
    assert.deepEqual(await fin, { fin: 'annule' });
    assert.equal(p.journal.at(-1), 'START');
    assert.equal(p.parcours.etat.etape, 'repos');
    assert.equal(p.parcours.etat.message, TEXTE_INSTALLATION_ANNULEE);
    assert.notEqual(p.parcours.etat.message, TEXTE_ANNULE);
  });

  it('TEXTE_INSTALLATION_ANNULEE : rien installé, pile inchangée, exemple à téléverser', () => {
    assert.match(TEXTE_INSTALLATION_ANNULEE, /[Aa]ucune installation/);
    assert.match(TEXTE_INSTALLATION_ANNULEE, /pile radio de la carte n'a pas changé/);
    assert.match(TEXTE_INSTALLATION_ANNULEE, /programme de lecture/);
    assert.match(TEXTE_INSTALLATION_ANNULEE, /[Tt]éléverser l'exemple/);
    assert.doesNotMatch(TEXTE_INSTALLATION_ANNULEE, /Vérification arrêtée/);
  });

  for (const [nom, daplink] of [
    ['non épinglé', { numero: 2, date: 20261001 }],
    ['illisible (null)', null],
    ['de développement (numéro 0)', { numero: 0, date: 20261126 }],
  ]) {
    it(`DAPLink ${nom} : étape daplink sans installation, « Plus tard » revient au repos avec START`, async () => {
      const p = preparer({ operateur: sansPile, carte: { daplink } });
      const fin = verifierConfirme(p);
      const etat = await etape(p.parcours, 'daplink');
      assert.equal(etat.encart.type, 'daplink');
      assert.equal(etat.encart.donnees.release, DAPLINK_EPINGLE.release);
      assert.equal(estOccupee(etat), true);
      p.parcours.confirmer('plus-tard');
      assert.deepEqual(await fin, { fin: 'plus-tard' });
      assert.equal(p.parcours.etat.etape, 'repos');
      assert.equal(p.journal.at(-1), 'START');
      assert.ok(!p.journal.includes('DELETE'));
      assert.ok(!p.journal.includes(`flash ${URLS.installation}`));
    });
  }

  it('DAPLink non épinglé : « installer » n installe rien', async () => {
    const p = preparer({ operateur: sansPile, carte: { daplink: null } });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'daplink');
    p.parcours.confirmer('installer');
    await fin;
    assert.ok(!p.journal.includes('DELETE'));
    assert.equal(p.journal.at(-1), 'START');
  });

  it('DAPLink non épinglé : « mettre-a-jour » relance la pile puis montre la mise à jour guidée', async () => {
    const p = preparer({ operateur: sansPile, carte: { daplink: null } });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'daplink');
    p.parcours.confirmer('mettre-a-jour');
    assert.deepEqual(await fin, { fin: 'daplink' });
    assert.equal(p.journal.at(-1), 'START');
    assert.equal(p.parcours.etat.etape, 'fini');
    assert.deepEqual(p.parcours.etat.daplink, { release: DAPLINK_EPINGLE.release });
  });

  it('daplink/firmware.json illisible : compte comme non épinglé', async () => {
    const p = preparer({ operateur: sansPile, recuperer: fauxRecuperer({ [URLS.index]: INDEX }) });
    const fin = verifierConfirme(p);
    const etat = await etape(p.parcours, 'daplink');
    assert.equal(etat.encart.donnees.release, null);
    p.parcours.confirmer('plus-tard');
    await fin;
    assert.ok(!p.journal.includes('DELETE'));
  });

  it('erreur de liaison série après le double STATUS : START tenté avant l erreur', async () => {
    const p = preparer({
      operateur: {
        version: [VERSION_PILE_EN_MARCHE, new ErreurLecteur(MESSAGE_SANS_CARTE)],
        relancer: [new ErreurLecteur(MESSAGE_SANS_CARTE)],
      },
    });
    const vues = [];
    p.parcours.abonner((etat) => vues.push([etat.etape, p.journal.at(-1)]));
    assert.deepEqual(await verifierConfirme(p), { fin: 'erreur', raison: 'autre' });
    assert.deepEqual(p.journal.slice(-3), ['STATUS', 'VERSION', 'START']);
    // L'étape erreur n'arrive qu'après START.
    assert.deepEqual(
      vues.find(([nom]) => nom === 'erreur'),
      ['erreur', 'START'],
    );
    assert.ok(p.parcours.etat.erreur);
  });

  it('annuler() pendant une lecture : arrêt à l étape suivante, START', async () => {
    const p = preparer();
    p.deps.creerOperateur = (liaison) => {
      const operateur = fauxOperateur(p.journal, {
        version: [VERSION_PILE_EN_MARCHE, VERSION_FUS],
        status: [
          () => {
            p.parcours.annuler();
            return STATUS_REPOS;
          },
        ],
      })(liaison);
      return operateur;
    };
    assert.deepEqual(await verifierConfirme(p), { fin: 'annule' });
    assert.deepEqual(p.journal.slice(-2), ['STATUS', 'START']);
    assert.equal(p.parcours.etat.etape, 'repos');
  });
});

describe('installation', () => {
  it('pile absente, DAPLink épinglé : DELETE, flash, UPGRADE, 60 s, relecture, START, fini', async () => {
    const p = preparer({
      operateur: {
        version: [VERSION_SANS_PILE, VERSION_SANS_PILE, VERSION_FUS],
      },
    });
    const fin = verifierConfirme(p);
    const etat = await etape(p.parcours, 'proposition');
    assert.equal(etat.encart.donnees.decision, 'absente');
    const decomptes = [];
    p.parcours.abonner((e) => {
      if (e.etape === 'attente') decomptes.push(e.decompte);
    });
    const etapes = [];
    p.parcours.abonner((e) => {
      if (etapes.at(-1) !== e.etape) etapes.push(e.etape);
    });
    const avant = p.journal.length;
    const attentesAvant = p.attentes.length;
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'fini' });
    assert.deepEqual(p.journal.slice(avant), [
      `get ${URLS.installation}`,
      'DELETE',
      'STATUS',
      `flash ${URLS.installation}`,
      'UPGRADE',
      'STATUS',
      'VERSION',
      'START',
    ]);
    // « proposition » d'abord : l'encart se ferme avant la suite.
    assert.deepEqual(etapes, [
      'proposition',
      'telechargement',
      'suppression',
      'ecriture',
      'upgrade',
      'attente',
      'relecture',
      'fini',
    ]);
    // Décompte visible de 60 à 1, une attente d'une seconde par pas.
    assert.equal(decomptes[0], 60);
    assert.equal(decomptes.at(-1), 1);
    assert.equal(new Set(decomptes).size, 60);
    const attentesApres = p.attentes.slice(attentesAvant);
    assert.equal(attentesApres.filter((ms) => ms === 1000).length, 60);
    const final = p.parcours.etat;
    assert.equal(final.etape, 'fini');
    assert.equal(final.decompte, null);
    assert.equal(final.versions.relue, '1.20.0');
    assert.match(final.message, /1\.20\.0/);
    assert.match(final.message, /[Tt]éléverser l'exemple/);
    assert.equal(estOccupee(final), false);
  });

  it('relecture avec un état 0x10 : relectures toutes les 10 s jusqu à 120 s, puis erreur, sans DELETE', async () => {
    const p = preparer({
      operateur: {
        ...sansPile,
        status: [STATUS_REPOS, STATUS_REPOS, { ...STATUS_REPOS, status: 0x10 }],
      },
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'fus-travaille' });
    const releves = apres(p.journal, 'UPGRADE');
    assert.equal(releves.filter((l) => l === 'STATUS').length, 13);
    assert.deepEqual(new Set(releves), new Set(['STATUS']));
    assert.equal(p.journal.filter((l) => l === 'DELETE').length, 1);
    assert.equal(p.attentes.filter((ms) => ms === DELAIS_PILE.pasRelecture).length, 12);
    assert.equal(p.parcours.etat.etape, 'erreur');
    assert.equal(p.parcours.etat.erreur, TEXTE_FUS_TRAVAILLE);
  });

  it('relecture : le FUS finit son travail, la suite reprend', async () => {
    const p = preparer({
      operateur: {
        version: [VERSION_SANS_PILE, VERSION_SANS_PILE, VERSION_FUS],
        status: [STATUS_REPOS, STATUS_REPOS, { ...STATUS_REPOS, status: 0x12 }, STATUS_REPOS],
      },
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'fini' });
    assert.deepEqual(apres(p.journal, 'UPGRADE'), ['STATUS', 'STATUS', 'VERSION', 'START']);
  });

  it('ErreurFus(4) pendant l upgrade : message en français avec le texte du code, sans START', async () => {
    const p = preparer({ operateur: { ...sansPile, upgrade: [new ErreurFus(4)] } });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'erreur', raison: 'installation-ratee' });
    assert.equal(p.parcours.etat.etape, 'erreur');
    assert.ok(p.parcours.etat.erreur.includes(texteErreurFus(4)));
    assert.match(p.parcours.etat.erreur, /EasyFlash/);
    assert.deepEqual(apres(p.journal, 'DELETE'), [
      'STATUS',
      `flash ${URLS.installation}`,
      'UPGRADE',
    ]);
  });

  it('carte perdue pendant l écriture : pile peut-être effacée, aucun réessai', async () => {
    const p = preparer({
      operateur: sansPile,
      carte: {
        flash: (url, carte) => {
          if (url !== URLS.installation) return true;
          carte.etat = { ...carte.etat, connectee: false };
          return false;
        },
      },
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'erreur', raison: 'installation-interrompue' });
    assert.equal(p.parcours.etat.erreur, TEXTE_PILE_PEUT_ETRE_EFFACEE);
    assert.equal(p.journal.filter((l) => l === `flash ${URLS.installation}`).length, 1);
    assert.deepEqual(apres(p.journal, `flash ${URLS.installation}`), []);
  });

  it('carte perdue pendant le décompte : pile peut-être effacée, plus rien n est envoyé', async () => {
    const p = preparer({ operateur: sansPile });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    let vus = 0;
    p.parcours.abonner((e) => {
      if (e.etape === 'attente' && ++vus === 10)
        p.carte.etat = { ...p.carte.etat, connectee: false };
    });
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'erreur', raison: 'installation-interrompue' });
    assert.equal(p.parcours.etat.erreur, TEXTE_PILE_PEUT_ETRE_EFFACEE);
    assert.deepEqual(apres(p.journal, 'UPGRADE'), []);
  });

  it('carte perdue pendant la relecture : pile peut-être effacée, sans START', async () => {
    const p = preparer({
      operateur: {
        ...sansPile,
        status: [STATUS_REPOS, STATUS_REPOS, new ErreurLecteur(MESSAGE_SANS_CARTE)],
      },
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.abonner((e) => {
      if (e.etape === 'relecture') p.carte.etat = { ...p.carte.etat, connectee: false };
    });
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'erreur', raison: 'installation-interrompue' });
    assert.equal(p.parcours.etat.erreur, TEXTE_PILE_PEUT_ETRE_EFFACEE);
    assert.ok(!apres(p.journal, 'DELETE').includes('START'));
  });

  // Le double STATUS de la relecture est parti : il a peut-être arrêté la
  // pile. Pas de START (le FUS travaille peut-être), mais une invitation à
  // relancer la pile par une nouvelle vérification.
  it('operator muet après l installation : sans conclure à un échec, invitation à relancer', async () => {
    const p = preparer({
      operateur: {
        ...sansPile,
        status: [STATUS_REPOS, STATUS_REPOS, new ErreurDelaiOperateur('STATUS')],
      },
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'sans-reponse' });
    assert.equal(p.parcours.etat.etape, 'fini');
    assert.equal(p.parcours.etat.erreur, null);
    assert.equal(p.parcours.etat.message, `${TEXTE_SANS_REPONSE} ${TEXTE_RELANCE_RATEE}`);
    assert.ok(!apres(p.journal, 'DELETE').includes('START'));
  });

  it('annuler() après DELETE est sans effet : l installation va à son terme', async () => {
    const p = preparer({
      operateur: { version: [VERSION_SANS_PILE, VERSION_SANS_PILE, VERSION_FUS] },
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.abonner((e) => {
      if (e.etape === 'ecriture') assert.equal(p.parcours.annuler(), false);
    });
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'fini' });
  });
});

describe('relecture après UPGRADE', () => {
  for (const [champ, code] of [
    ['last_fus_status', 0x03],
    ['last_ws_status', 0x11],
  ]) {
    it(`${champ} non nul et pile absente : échec avec le texte du code, VERSION puis START`, async () => {
      const p = preparer({
        operateur: {
          ...sansPile,
          status: [STATUS_REPOS, STATUS_REPOS, { ...STATUS_REPOS, [champ]: code }],
        },
      });
      const fin = verifierConfirme(p);
      await etape(p.parcours, 'proposition');
      p.parcours.confirmer('installer');
      assert.deepEqual(await fin, { fin: 'erreur', raison: 'installation-ratee' });
      assert.equal(p.parcours.etat.etape, 'erreur');
      assert.ok(p.parcours.etat.erreur.includes(texteErreurFus(code)));
      assert.match(p.parcours.etat.erreur, /Aucune pile radio/);
      assert.equal(p.parcours.etat.erreur.match(/EasyFlash/g).length, 1);
      assert.deepEqual(apres(p.journal, 'UPGRADE'), ['STATUS', 'VERSION', 'START']);
      assert.equal(p.journal.filter((l) => l === 'DELETE').length, 1);
      assert.equal(p.journal.filter((l) => l === 'UPGRADE').length, 1);
    });

    it(`${champ} non nul et pile épinglée relue : réussite, START, code non affiché`, async () => {
      const p = preparer({
        operateur: {
          version: [VERSION_SANS_PILE, VERSION_SANS_PILE, VERSION_FUS],
          status: [STATUS_REPOS, STATUS_REPOS, { ...STATUS_REPOS, [champ]: code }],
        },
      });
      const fin = verifierConfirme(p);
      await etape(p.parcours, 'proposition');
      p.parcours.confirmer('installer');
      assert.deepEqual(await fin, { fin: 'fini' });
      const etat = p.parcours.etat;
      assert.equal(etat.etape, 'fini');
      assert.equal(etat.erreur, null);
      assert.equal(etat.versions.relue, '1.20.0');
      assert.match(etat.message, /1\.20\.0/);
      assert.ok(!etat.message.includes(texteErreurFus(code)));
      assert.deepEqual(apres(p.journal, 'UPGRADE'), ['STATUS', 'VERSION', 'START']);
    });

    it(`${champ} non nul et autre pile relue : échec avec les deux textes, START`, async () => {
      const p = preparer({
        operateur: {
          version: [
            VERSION_SANS_PILE,
            VERSION_SANS_PILE,
            { ...VERSION_FUS, copro_fw_version: '1.19.0' },
          ],
          status: [STATUS_REPOS, STATUS_REPOS, { ...STATUS_REPOS, [champ]: code }],
        },
      });
      const fin = verifierConfirme(p);
      await etape(p.parcours, 'proposition');
      p.parcours.confirmer('installer');
      assert.deepEqual(await fin, { fin: 'erreur', raison: 'installation-ratee' });
      const erreur = p.parcours.etat.erreur;
      assert.ok(erreur.includes(texteErreurFus(code)));
      assert.ok(erreur.includes(texteAutrePile('1.19.0', '1.20.0')));
      assert.deepEqual(apres(p.journal, 'UPGRADE'), ['STATUS', 'VERSION', 'START']);
    });
  }

  it('pile absente sans code : échec, START envoyé, sans DELETE ni nouvelle proposition', async () => {
    const p = preparer({ operateur: sansPile });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    // Après « Installer la pile radio », aucune question ne revient.
    const propositions = [];
    p.parcours.abonner((e) => {
      if (e.encart !== null) propositions.push(e.encart.type);
    });
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'erreur', raison: 'installation-ratee' });
    assert.equal(p.parcours.etat.erreur, TEXTE_PILE_ABSENTE_APRES);
    assert.deepEqual(apres(p.journal, 'UPGRADE'), ['STATUS', 'VERSION', 'START']);
    assert.equal(p.journal.filter((l) => l === 'DELETE').length, 1);
    assert.deepEqual(propositions, []);
  });

  it('relecture sans version de pile, hors FUS : TEXTE_PILE_ABSENTE_APRES, START', async () => {
    const p = preparer({
      operateur: {
        version: [
          VERSION_SANS_PILE,
          VERSION_SANS_PILE,
          { command: 'Version', status: 0, fus_version: 0, copro_fw_version: '' },
        ],
      },
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'erreur', raison: 'installation-ratee' });
    assert.equal(p.parcours.etat.etape, 'erreur');
    assert.equal(p.parcours.etat.erreur, TEXTE_PILE_ABSENTE_APRES);
    assert.equal(p.parcours.etat.versions.relue, null);
    assert.deepEqual(apres(p.journal, 'UPGRADE'), ['STATUS', 'VERSION', 'START']);
  });

  it('TEXTE_PILE_ABSENTE_APRES : relancer la vérification, ou EasyFlash', () => {
    assert.match(TEXTE_PILE_ABSENTE_APRES, /^Aucune pile radio n'est lue après l'installation\./);
    assert.match(TEXTE_PILE_ABSENTE_APRES, /« Vérifier la pile radio »/);
    assert.ok(TEXTE_PILE_ABSENTE_APRES.includes(LIBELLE_RENVOI));
    assert.match(TEXTE_PILE_ABSENTE_APRES, /DapLink-EasyFlash/);
  });

  it('pile relue en marche, bonne version et bonne taille : réussite', async () => {
    const p = preparer({
      operateur: { version: [VERSION_SANS_PILE, VERSION_SANS_PILE, VERSION_PILE_EN_MARCHE] },
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'fini' });
    assert.deepEqual(apres(p.journal, 'UPGRADE'), ['STATUS', 'VERSION', 'START']);
  });

  it('pile relue en marche, bonne version mais autre taille : échec, START', async () => {
    const p = preparer({
      operateur: {
        version: [
          VERSION_SANS_PILE,
          VERSION_SANS_PILE,
          { ...VERSION_PILE_EN_MARCHE, ws_version: 0x070d0010 },
        ],
      },
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'erreur', raison: 'installation-ratee' });
    assert.match(p.parcours.etat.erreur, /16 secteurs/);
    assert.match(p.parcours.etat.erreur, /20 secteurs/);
    assert.deepEqual(apres(p.journal, 'UPGRADE'), ['STATUS', 'VERSION', 'START']);
  });

  it('un champ error dans la réponse de la relecture n est plus lu', async () => {
    const p = preparer({
      operateur: {
        version: [VERSION_SANS_PILE, VERSION_SANS_PILE, VERSION_FUS],
        status: [STATUS_REPOS, STATUS_REPOS, { ...STATUS_REPOS, error: 254 }],
      },
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'fini' });
  });

  it('START raté après une pile relue en place : fin normale, jamais « peut-être effacée »', async () => {
    const p = preparer({
      operateur: {
        version: [VERSION_SANS_PILE, VERSION_SANS_PILE, VERSION_FUS],
        relancer: [new ErreurLecteur(MESSAGE_SANS_CARTE)],
      },
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'fini' });
    const etat = p.parcours.etat;
    assert.equal(etat.etape, 'fini');
    assert.equal(etat.erreur, null);
    assert.notEqual(etat.message, TEXTE_PILE_PEUT_ETRE_EFFACEE);
    assert.match(etat.message, /1\.20\.0/);
    // La pile n'a peut-être pas redémarré : une nouvelle vérification la relance.
    assert.match(etat.message, /Vérifier la pile radio/);
    assert.equal(apres(p.journal, 'UPGRADE').at(-1), 'START');
  });

  it('START raté après une autre pile relue : message de l autre pile', async () => {
    const p = preparer({
      operateur: {
        version: [
          VERSION_SANS_PILE,
          VERSION_SANS_PILE,
          { ...VERSION_FUS, copro_fw_version: '1.19.0' },
        ],
        relancer: [new ErreurLecteur(MESSAGE_SANS_CARTE)],
      },
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'erreur', raison: 'installation-ratee' });
    assert.notEqual(p.parcours.etat.erreur, TEXTE_PILE_PEUT_ETRE_EFFACEE);
    assert.match(p.parcours.etat.erreur, /1\.19\.0/);
  });
});

// UPGRADE muet 10 s (ErreurDelaiOperateur) : la commande est écrite et le FUS
// travaille peut-être. Le parcours continue comme si elle était acceptée :
// une minute d'attente, puis la relecture décide.
describe('UPGRADE sans réponse', () => {
  const muet = { upgrade: [new ErreurDelaiOperateur('UPGRADE')] };

  it('pile épinglée relue : réussite après l attente d une minute', async () => {
    const p = preparer({
      operateur: { ...muet, version: [VERSION_SANS_PILE, VERSION_SANS_PILE, VERSION_FUS] },
    });
    const etapes = [];
    p.parcours.abonner((e) => {
      if (etapes.at(-1) !== e.etape) etapes.push(e.etape);
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    const attentesAvant = p.attentes.length;
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'fini' });
    assert.deepEqual(apres(p.journal, 'UPGRADE'), ['STATUS', 'VERSION', 'START']);
    assert.equal(p.journal.filter((l) => l === 'DELETE').length, 1);
    assert.equal(p.journal.filter((l) => l === 'UPGRADE').length, 1);
    assert.equal(p.attentes.slice(attentesAvant).filter((ms) => ms === 1000).length, 60);
    assert.deepEqual(etapes.slice(-4), ['upgrade', 'attente', 'relecture', 'fini']);
    assert.equal(p.parcours.etat.versions.relue, '1.20.0');
    assert.notEqual(p.parcours.etat.erreur, TEXTE_PILE_PEUT_ETRE_EFFACEE);
  });

  it('pile absente à la relecture : échec qui renvoie vers EasyFlash', async () => {
    const p = preparer({ operateur: { ...muet, ...sansPile } });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'erreur', raison: 'installation-ratee' });
    assert.equal(p.parcours.etat.erreur, TEXTE_PILE_ABSENTE_APRES);
    assert.match(p.parcours.etat.erreur, /EasyFlash/);
    assert.deepEqual(apres(p.journal, 'UPGRADE'), ['STATUS', 'VERSION', 'START']);
  });

  it('autre pile relue : échec qui renvoie vers EasyFlash', async () => {
    const p = preparer({
      operateur: {
        ...muet,
        version: [
          VERSION_SANS_PILE,
          VERSION_SANS_PILE,
          { ...VERSION_FUS, copro_fw_version: '1.19.0' },
        ],
      },
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'erreur', raison: 'installation-ratee' });
    assert.equal(p.parcours.etat.erreur, texteAutrePile('1.19.0', '1.20.0'));
  });

  it('relecture muette aussi : pile peut-être effacée ou arrêtée, sans START', async () => {
    const p = preparer({
      operateur: {
        ...muet,
        ...sansPile,
        status: [STATUS_REPOS, STATUS_REPOS, new ErreurDelaiOperateur('STATUS')],
      },
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'erreur', raison: 'installation-interrompue' });
    assert.equal(p.parcours.etat.erreur, TEXTE_PILE_PEUT_ETRE_ARRETEE);
    assert.deepEqual(apres(p.journal, 'UPGRADE'), ['STATUS']);
  });

  it('texte de la pile peut-être arrêtée : relancer par une nouvelle vérification, ou EasyFlash', () => {
    assert.match(TEXTE_PILE_PEUT_ETRE_ARRETEE, /peut-être effacée/);
    assert.match(TEXTE_PILE_PEUT_ETRE_ARRETEE, /arrêtée/);
    assert.match(TEXTE_PILE_PEUT_ETRE_ARRETEE, /de nouveau sur « Vérifier la pile radio »/);
    assert.match(TEXTE_PILE_PEUT_ETRE_ARRETEE, /EasyFlash/);
  });

  it('carte perdue pendant l attente : pile peut-être effacée', async () => {
    const p = preparer({ operateur: { ...muet, ...sansPile } });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.abonner((e) => {
      if (e.etape === 'attente') p.carte.etat = { ...p.carte.etat, connectee: false };
    });
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'erreur', raison: 'installation-interrompue' });
    assert.equal(p.parcours.etat.erreur, TEXTE_PILE_PEUT_ETRE_EFFACEE);
    assert.deepEqual(apres(p.journal, 'UPGRADE'), []);
  });

  it('VERSION de la relecture muet aussi : START tenté, puis pile peut-être effacée', async () => {
    const p = preparer({
      operateur: {
        ...muet,
        version: [VERSION_SANS_PILE, VERSION_SANS_PILE, new ErreurDelaiOperateur('VERSION')],
      },
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'erreur', raison: 'installation-interrompue' });
    assert.equal(p.parcours.etat.erreur, TEXTE_PILE_PEUT_ETRE_EFFACEE);
    assert.deepEqual(apres(p.journal, 'UPGRADE'), ['STATUS', 'VERSION', 'START']);
  });

  it('VERSION de la relecture muet et START raté : pile peut-être effacée ou arrêtée', async () => {
    const p = preparer({
      operateur: {
        ...muet,
        version: [VERSION_SANS_PILE, VERSION_SANS_PILE, new ErreurDelaiOperateur('VERSION')],
        relancer: [new Error('liaison perdue')],
      },
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'erreur', raison: 'installation-interrompue' });
    assert.equal(p.parcours.etat.erreur, TEXTE_PILE_PEUT_ETRE_ARRETEE);
    assert.equal(apres(p.journal, 'UPGRADE').at(-1), 'START');
  });

  it('ErreurFus pendant l upgrade reste un échec immédiat, sans attente', async () => {
    const p = preparer({ operateur: { ...sansPile, upgrade: [new ErreurFus(4)] } });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    const attentesAvant = p.attentes.length;
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'erreur', raison: 'installation-ratee' });
    assert.ok(p.parcours.etat.erreur.includes(texteErreurFus(4)));
    assert.deepEqual(apres(p.journal, 'UPGRADE'), []);
    assert.ok(!p.attentes.slice(attentesAvant).includes(1000));
  });
});

// VERSION de la relecture sans réponse : le double STATUS qui le précède a
// arrêté la pile, START est tenté avant de conclure.
describe('VERSION de la relecture sans réponse', () => {
  // Une file neuve par test : le faux operator consomme ses files.
  const versionMuette = () => ({
    version: [VERSION_SANS_PILE, VERSION_SANS_PILE, new ErreurDelaiOperateur('VERSION')],
  });

  it('START tenté, puis fin sans réponse', async () => {
    const p = preparer({ operateur: versionMuette() });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'sans-reponse' });
    assert.deepEqual(apres(p.journal, 'UPGRADE'), ['STATUS', 'VERSION', 'START']);
    assert.equal(p.parcours.etat.etape, 'fini');
    assert.equal(p.parcours.etat.message, TEXTE_SANS_REPONSE);
  });

  it('START raté : fin sans réponse, invitation à relancer la pile', async () => {
    const p = preparer({
      operateur: { ...versionMuette(), relancer: [new Error('liaison perdue')] },
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'sans-reponse' });
    assert.equal(apres(p.journal, 'UPGRADE').at(-1), 'START');
    assert.equal(p.parcours.etat.message, `${TEXTE_SANS_REPONSE} ${TEXTE_RELANCE_RATEE}`);
  });
});

describe('téléchargement avant DELETE', () => {
  const sansInstallation = { [URLS.index]: INDEX, [URLS.daplink]: DAPLINK_EPINGLE };

  for (const [nom, recuperer] of [
    ['réponse 404', fauxRecuperer(sansInstallation)],
    [
      'réseau coupé',
      async (url, options) => {
        if (url === URLS.installation) throw new TypeError('Failed to fetch');
        return fauxRecuperer()(url, options);
      },
    ],
    [
      'corps interrompu',
      async (url, options) => {
        const reponse = await fauxRecuperer()(url, options);
        if (url !== URLS.installation) return reponse;
        return {
          ...reponse,
          arrayBuffer: async () => {
            throw new TypeError('network error');
          },
        };
      },
    ],
  ]) {
    it(`${nom} : ni DELETE ni flash, START, erreur qui dit que rien n a été effacé`, async () => {
      const p = preparer({ operateur: sansPile, recuperer });
      const fin = verifierConfirme(p);
      await etape(p.parcours, 'proposition');
      p.parcours.confirmer('installer');
      assert.deepEqual(await fin, { fin: 'erreur', raison: 'telechargement' });
      assert.deepEqual(apres(p.journal, `get ${URLS.installation}`), ['START']);
      assert.ok(!p.journal.includes('DELETE'));
      assert.ok(!p.journal.includes(`flash ${URLS.installation}`));
      assert.equal(p.parcours.etat.etape, 'erreur');
      assert.equal(p.parcours.etat.erreur, TEXTE_TELECHARGEMENT_PILE);
      assert.match(TEXTE_TELECHARGEMENT_PILE, /rien n'a été effacé/);
    });
  }

  it('le .hex est téléchargé sans cache périmé, avant DELETE', async () => {
    const vus = [];
    const p = preparer({
      operateur: { version: [VERSION_SANS_PILE, VERSION_SANS_PILE, VERSION_FUS] },
      recuperer: async (url, options) => {
        vus.push([url, options]);
        return fauxRecuperer()(url, options);
      },
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'fini' });
    assert.deepEqual(
      vus.find(([url]) => url === URLS.installation),
      [URLS.installation, { cache: 'no-cache' }],
    );
    const avantDelete = p.journal.slice(0, p.journal.indexOf('DELETE'));
    assert.ok(avantDelete.includes(`get ${URLS.installation}`));
  });

  // Sans pile, puis la pile relue après l'installation (une file neuve par
  // test : le faux operator la vide).
  const installee = () => ({ version: [VERSION_SANS_PILE, VERSION_SANS_PILE, VERSION_FUS] });

  it('le .hex écrit est celui lu avant DELETE, sans second téléchargement', async () => {
    const p = preparer({ operateur: installee() });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'fini' });
    assert.equal(new TextDecoder().decode(p.carte.donnees), HEX_INSTALLATION);
    assert.equal(p.journal.filter((l) => l === `get ${URLS.installation}`).length, 1);
  });

  it('réseau perdu après DELETE : l écriture se fait avec les octets déjà lus', async () => {
    const source = fauxRecuperer();
    let lus = 0;
    const p = preparer({
      operateur: installee(),
      recuperer: (url, options) => {
        if (url === URLS.installation && ++lus > 1) throw new TypeError('Failed to fetch');
        return source(url, options);
      },
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'fini' });
    assert.equal(new TextDecoder().decode(p.carte.donnees), HEX_INSTALLATION);
    assert.ok(!p.journal.some((l) => l.startsWith('ERREUR')));
  });

  it('.hex vide : ni DELETE ni flash, START', async () => {
    const p = preparer({
      operateur: sansPile,
      recuperer: fauxRecuperer({
        [URLS.index]: INDEX,
        [URLS.daplink]: DAPLINK_EPINGLE,
        [URLS.installation]: '',
      }),
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'erreur', raison: 'telechargement' });
    assert.equal(p.parcours.etat.erreur, TEXTE_TELECHARGEMENT_PILE);
    assert.deepEqual(apres(p.journal, `get ${URLS.installation}`), ['START']);
  });

  it('carte perdue pendant le téléchargement : ni DELETE ni flash', async () => {
    const p = preparer({
      operateur: sansPile,
      recuperer: async (url, options) => {
        if (url === URLS.installation) p.carte.etat = { ...p.carte.etat, connectee: false };
        return fauxRecuperer()(url, options);
      },
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'erreur', raison: 'carte-perdue' });
    assert.ok(!p.journal.includes('DELETE'));
    assert.ok(!p.journal.includes(`flash ${URLS.installation}`));
  });

  it('annuler() pendant le téléchargement : arrêt avant DELETE, START', async () => {
    const p = preparer({
      operateur: sansPile,
      recuperer: async (url, options) => {
        if (url === URLS.installation) p.parcours.annuler();
        return fauxRecuperer()(url, options);
      },
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'annule' });
    assert.ok(!p.journal.includes('DELETE'));
    assert.equal(p.journal.at(-1), 'START');
    assert.equal(p.parcours.etat.message, TEXTE_INSTALLATION_ANNULEE);
  });
});

describe('empreinte du .hex d installation', () => {
  // Fin attendue : ni DELETE ni flash, START, erreur qui dit que rien n'a été
  // effacé.
  async function sansEffacement(p) {
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'erreur', raison: 'empreinte' });
    assert.deepEqual(apres(p.journal, `get ${URLS.installation}`), ['START']);
    assert.ok(!p.journal.includes('DELETE'));
    assert.ok(!p.journal.includes(`flash ${URLS.installation}`));
    assert.equal(p.parcours.etat.etape, 'erreur');
    assert.equal(p.parcours.etat.erreur, TEXTE_EMPREINTE_PILE);
  }

  it('TEXTE_EMPREINTE_PILE dit que rien n a été effacé et renvoie vers EasyFlash', () => {
    assert.match(TEXTE_EMPREINTE_PILE, /rien n'a été effacé/);
    assert.ok(TEXTE_EMPREINTE_PILE.includes(LIBELLE_RENVOI));
  });

  it('empreinte calculée par défaut (SHA-256) : égale à l index, installation', async () => {
    const p = preparer({
      operateur: { version: [VERSION_SANS_PILE, VERSION_SANS_PILE, VERSION_FUS] },
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'fini' });
    assert.equal(p.journal.filter((l) => l === 'DELETE').length, 1);
  });

  it('empreinte injectable : reçoit les octets téléchargés, avant DELETE', async () => {
    const vus = [];
    const p = preparer({
      operateur: { version: [VERSION_SANS_PILE, VERSION_SANS_PILE, VERSION_FUS] },
      empreinte: async (donnees) => {
        vus.push(new TextDecoder().decode(donnees));
        p.journal.push('empreinte');
        return INDEX.sha256Installation;
      },
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'fini' });
    assert.deepEqual(vus, [HEX_INSTALLATION]);
    const i = p.journal.indexOf('empreinte');
    assert.equal(p.journal[i - 1], `get ${URLS.installation}`);
    assert.equal(p.journal[i + 1], 'DELETE');
  });

  it('empreinte différente : ni DELETE ni flash, START, rien n est effacé', async () => {
    await sansEffacement(preparer({ operateur: sansPile, empreinte: async () => 'f'.repeat(64) }));
  });

  it('.hex téléchargé différent de celui du build : même arrêt (SHA-256 par défaut)', async () => {
    const recuperer = fauxRecuperer({
      [URLS.index]: INDEX,
      [URLS.daplink]: DAPLINK_EPINGLE,
      [URLS.installation]: ':00000001FF\n',
    });
    await sansEffacement(preparer({ operateur: sansPile, recuperer }));
  });

  it('index.json sans sha256Installation : même arrêt, empreinte non calculée', async () => {
    const { sha256Installation, ...sansEmpreinte } = INDEX;
    assert.ok(sha256Installation);
    let calculs = 0;
    const recuperer = fauxRecuperer({
      [URLS.index]: sansEmpreinte,
      [URLS.daplink]: DAPLINK_EPINGLE,
      [URLS.installation]: HEX_INSTALLATION,
    });
    await sansEffacement(
      preparer({
        operateur: sansPile,
        recuperer,
        empreinte: async () => {
          calculs += 1;
          return INDEX.sha256Installation;
        },
      }),
    );
    assert.equal(calculs, 0);
  });

  it('calcul de l empreinte en échec : même arrêt', async () => {
    await sansEffacement(
      preparer({
        operateur: sansPile,
        empreinte: async () => {
          throw new Error('crypto.subtle indisponible');
        },
      }),
    );
  });

  it('lirePileEpinglee lit sha256Installation (64 chiffres hexadécimaux), null sinon', () => {
    assert.equal(lirePileEpinglee(INDEX).sha256Installation, INDEX.sha256Installation);
    const sans = { ...INDEX };
    delete sans.sha256Installation;
    assert.equal(lirePileEpinglee(sans).sha256Installation, null);
    for (const valeur of ['abc', 42, 'g'.repeat(64), `${INDEX.sha256Installation}0`]) {
      assert.equal(
        lirePileEpinglee({ ...INDEX, sha256Installation: valeur }).sha256Installation,
        null,
      );
    }
    assert.equal(
      lirePileEpinglee({ ...INDEX, sha256Installation: INDEX.sha256Installation.toUpperCase() })
        .sha256Installation,
      INDEX.sha256Installation,
    );
  });
});

describe('carte perdue pendant une question', () => {
  // L'interface appelle annuler() quand la carte disparaît pendant une
  // question (PileRadio/index.js).
  const perdre = (p) => {
    p.carte.etat = { ...p.carte.etat, connectee: false };
    p.parcours.annuler();
  };

  it('première confirmation : message de carte perdue, rien n est envoyé', async () => {
    const p = preparer();
    const fin = p.parcours.verifier(ID, p.deps);
    await etape(p.parcours, 'confirmation-verification');
    perdre(p);
    assert.deepEqual(await fin, { fin: 'erreur', raison: 'carte-perdue' });
    assert.deepEqual(p.journal, []);
    assert.equal(p.parcours.etat.etape, 'erreur');
    assert.equal(p.parcours.etat.id, ID);
    assert.equal(p.parcours.etat.erreur, TEXTE_CARTE_PERDUE_PILE);
    assert.equal(p.parcours.etat.message, null);
  });

  for (const [question, options] of [
    ['proposition', { operateur: sansPile }],
    ['daplink', { operateur: sansPile, carte: { daplink: null } }],
  ]) {
    it(`${question} : message de carte perdue, pas « annulé »`, async () => {
      const p = preparer(options);
      const fin = verifierConfirme(p);
      await etape(p.parcours, question);
      perdre(p);
      assert.deepEqual(await fin, { fin: 'erreur', raison: 'carte-perdue' });
      assert.equal(p.parcours.etat.etape, 'erreur');
      assert.equal(p.parcours.etat.erreur, TEXTE_CARTE_PERDUE_PILE);
      assert.notEqual(p.parcours.etat.message, TEXTE_ANNULE);
      assert.equal(p.parcours.etat.encart, null);
      assert.ok(!p.journal.includes('DELETE'));
    });
  }

  it('carte toujours là : annuler() sur la proposition dit qu aucune installation n a eu lieu', async () => {
    const p = preparer({ operateur: sansPile });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.annuler();
    await fin;
    assert.equal(p.parcours.etat.message, TEXTE_INSTALLATION_ANNULEE);
  });

  it('carte toujours là : annuler() pendant une lecture garde « Vérification arrêtée »', async () => {
    const p = preparer({ operateur: sansPile, carte: { daplink: null } });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'daplink');
    p.parcours.annuler();
    await fin;
    assert.equal(p.parcours.etat.message, TEXTE_ANNULE);
  });

  it('TEXTE_CARTE_PERDUE_PILE : rebrancher, puis vérifier', () => {
    assert.match(TEXTE_CARTE_PERDUE_PILE, /rebrancher.*« Vérifier la pile radio »/);
    assert.doesNotMatch(TEXTE_CARTE_PERDUE_PILE, /Connecter la carte/);
  });

  it('TEXTE_OPERATEUR_MUET : rebrancher, puis vérifier', () => {
    assert.match(TEXTE_OPERATEUR_MUET, /rebrancher.*« Vérifier la pile radio »/);
    assert.doesNotMatch(TEXTE_OPERATEUR_MUET, /Connecter la carte/);
  });
});

describe('oublierErreur', () => {
  it('une vérification finie en erreur revient au repos', async () => {
    const p = preparer({ recuperer: fauxRecuperer({}) });
    await verifierConfirme(p);
    assert.equal(p.parcours.etat.etape, 'erreur');
    assert.equal(p.parcours.oublierErreur(), true);
    assert.equal(p.parcours.etat.etape, 'repos');
    assert.equal(p.parcours.etat.erreur, null);
    assert.equal(p.parcours.etat.id, null);
  });

  it('sans effet hors erreur, et pendant une vérification', async () => {
    const p = preparer();
    await verifierConfirme(p);
    assert.equal(p.parcours.etat.etape, 'a-jour');
    assert.equal(p.parcours.oublierErreur(), false);
    assert.equal(p.parcours.etat.etape, 'a-jour');
    const fin = p.parcours.verifier(ID, p.deps);
    await etape(p.parcours, 'confirmation-verification');
    assert.equal(p.parcours.oublierErreur(), false);
    p.parcours.annuler();
    await fin;
  });
});

describe('occupation', () => {
  it('pendant le parcours, estOccupee est vrai et une seconde vérification est refusée', async () => {
    const p = preparer({ operateur: sansPile });
    const fin = verifierConfirme(p);
    const etat = await etape(p.parcours, 'proposition');
    assert.equal(estOccupee(etat), true);
    const flashs = p.journal.filter((l) => l.startsWith('flash')).length;
    assert.deepEqual(await p.parcours.verifier('BLE/Autre', p.deps), { fin: 'occupe' });
    assert.equal(p.journal.filter((l) => l.startsWith('flash')).length, flashs);
    assert.equal(p.parcours.etat.id, ID);
    p.parcours.annuler();
    await fin;
    // Le parcours fini, une nouvelle vérification est possible.
    const encore = p.parcours.verifier(ID, p.deps);
    await etape(p.parcours, 'confirmation-verification');
    p.parcours.annuler();
    assert.deepEqual(await encore, { fin: 'annule' });
  });

  it('une seconde vérification est refusée pendant la confirmation', async () => {
    const p = preparer();
    const fin = p.parcours.verifier(ID, p.deps);
    await etape(p.parcours, 'confirmation-verification');
    assert.deepEqual(await p.parcours.verifier('BLE/Autre', p.deps), { fin: 'occupe' });
    p.parcours.annuler();
    await fin;
  });

  it('refusée pendant un essai MicroPython occupé : rien ne change', async () => {
    const p = preparer();
    let occupe = true;
    p.deps.microPythonOccupe = () => occupe;
    assert.deepEqual(await p.parcours.verifier(ID, p.deps), { fin: 'occupe' });
    assert.equal(p.parcours.etat, ETAT_INITIAL_PILE);
    assert.deepEqual(p.journal, []);
    occupe = false;
    const fin = p.parcours.verifier(ID, p.deps);
    await etape(p.parcours, 'confirmation-verification');
    p.parcours.annuler();
    assert.deepEqual(await fin, { fin: 'annule' });
  });

  it('essai MicroPython lancé pendant la première question : arrêt avant l operator', async () => {
    const p = preparer();
    let occupe = false;
    p.deps.microPythonOccupe = () => occupe;
    const fin = p.parcours.verifier(ID, p.deps);
    await etape(p.parcours, 'confirmation-verification');
    occupe = true;
    p.parcours.confirmer('continuer');
    assert.deepEqual(await fin, { fin: 'erreur', raison: 'micropython-occupe' });
    assert.deepEqual(p.journal, []);
    assert.equal(p.parcours.etat.erreur, TEXTE_MICROPYTHON_OCCUPE);
  });

  it('refusée quand la carte est occupée', async () => {
    const p = preparer();
    p.carte.etat = { connectee: true, occupee: true };
    assert.deepEqual(await p.parcours.verifier(ID, p.deps), { fin: 'occupe' });
    assert.equal(p.parcours.etat.etape, 'repos');
  });

  it('carte déconnectée : confirmation d abord, annulation propre sans connexion', async () => {
    const p = preparer();
    let appelsConnexion = 0;
    p.carte.etat = { connectee: false, occupee: false, erreur: null };
    p.carte.connecter = async () => {
      appelsConnexion += 1;
    };
    const fin = p.parcours.verifier(ID, p.deps);
    await etape(p.parcours, 'confirmation-verification');
    assert.equal(appelsConnexion, 0);
    p.parcours.confirmer('annuler');
    assert.deepEqual(await fin, { fin: 'annule' });
    assert.equal(appelsConnexion, 0);
    assert.equal(p.parcours.etat.etape, 'repos');
    assert.equal(p.parcours.etat.erreur, null);
  });

  it('carte déconnectée : connexion à la volée après Continuer puis vérification', async () => {
    const p = preparer();
    let appelsConnexion = 0;
    p.carte.etat = { connectee: false, occupee: false, erreur: null };
    p.carte.connecter = async () => {
      appelsConnexion += 1;
      p.carte.etat = { connectee: true, occupee: false, erreur: null };
    };
    const fin = p.parcours.verifier(ID, p.deps);
    await etape(p.parcours, 'confirmation-verification');
    p.parcours.confirmer('continuer');
    assert.deepEqual(await fin, { fin: 'a-jour' });
    assert.equal(appelsConnexion, 1);
  });

  it('carte déconnectée : connexion annulée renvoie erreur sans flasher l operator', async () => {
    const p = preparer();
    p.carte.etat = { connectee: false, occupee: false, erreur: null };
    p.carte.connecter = async () => {
      p.carte.etat = { connectee: false, occupee: false, erreur: 'Aucune carte choisie.' };
    };
    const fin = p.parcours.verifier(ID, p.deps);
    await etape(p.parcours, 'confirmation-verification');
    p.parcours.confirmer('continuer');
    assert.deepEqual(await fin, { fin: 'erreur', raison: 'connexion' });
    assert.equal(p.parcours.etat.erreur, 'Aucune carte choisie.');
    assert.deepEqual(p.journal, []);
  });

  it('estOccupee : de operateur à relecture, hors confirmation et fins', () => {
    const occupees = [
      'operateur',
      'lecture',
      'proposition',
      'daplink',
      'telechargement',
      'suppression',
      'ecriture',
      'upgrade',
      'attente',
      'relecture',
    ];
    for (const nom of occupees) assert.equal(estOccupee({ etape: nom }), true, nom);
    for (const nom of ['repos', 'confirmation-verification', 'a-jour', 'fini', 'erreur']) {
      assert.equal(estOccupee({ etape: nom }), false, nom);
    }
  });

  it('pas de parcours unique exporté : chaque hôte crée le sien', () => {
    assert.equal(module.parcoursPile, undefined);
    assert.equal(typeof creerParcoursPile().verifier, 'function');
  });

  it('DELAIS_PILE', () => {
    assert.deepEqual(DELAIS_PILE, {
      apresCommande: 1000,
      avantUpgrade: 5000,
      ligneUpgrade: 10000,
      attenteApresUpgrade: 60000,
      relectureMax: 120000,
      pasRelecture: 10000,
      demarrageOperateur: 2000,
      relancePile: 2000,
    });
  });
});

// Le vrai operator (operateur.mjs) sur une liaison série simulée, qui répond
// avec les lignes telles que les écrit le binaire épinglé
// (static/pile-radio/operateur.hex) : DELETE avec la clé "command " (une
// espace), UPGRADE avec « Upgrade » puis « Upgrade(status) ». Ces tests
// vérifient le protocole, pas un simulacre de l'operator.
describe('avec le vrai operator', () => {
  const LIGNE_VERSION_SANS_PILE =
    '{"command": "Version", "status": 0, "fus_version": 16908288, "copro_fw_version": "0.0.0", "ws_version": 0}\n';
  const LIGNE_VERSION_INSTALLEE =
    '{"command": "Version", "status": 0, "fus_version": 16908288, "copro_fw_version": "1.20.0", "ws_version": 18087938}\n';
  const LIGNES_STATUS =
    '{"command": "Status", "status": 255, "error": 254}\n' +
    '{"command": "Status", "status": 0, "last_fus_status": 0, "last_ws_status": 0, "current_ws": 1}\n';
  const LIGNE_DELETE = '{"command ": "Delete", "status": 0}\n';

  // upgrade : lignes émises après UPGRADE ; ensuite VERSION relit la pile
  // installée. statusApres(n) : lignes émises par le n-ième STATUS après
  // UPGRADE (par défaut, les deux lignes habituelles).
  function brancher(p, upgrade, { statusApres = () => LIGNES_STATUS } = {}) {
    const ecouteurs = new Set();
    let installee = false;
    let statusApresUpgrade = 0;
    const emettre = (t) => {
      for (const fn of [...ecouteurs]) fn(new TextEncoder().encode(t));
    };
    p.carte.ecouterSerie = (fn) => {
      ecouteurs.add(fn);
      return () => ecouteurs.delete(fn);
    };
    p.carte.ecrireSerie = async (octets) => {
      const commande = new TextDecoder().decode(octets).trim();
      p.journal.push(commande);
      if (commande === 'VERSION') {
        emettre(installee ? LIGNE_VERSION_INSTALLEE : LIGNE_VERSION_SANS_PILE);
      } else if (commande === 'STATUS') {
        emettre(installee ? statusApres(statusApresUpgrade++) : LIGNES_STATUS);
      } else if (commande === 'DELETE') emettre(LIGNE_DELETE);
      else if (commande === 'UPGRADE') {
        installee = true;
        emettre(upgrade);
      }
    };
    delete p.deps.creerOperateur;
  }

  it('UPGRADE sans aucune ligne : attente, relecture de la pile installée, fini', async () => {
    const p = preparer();
    brancher(p, '');
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'fini' });
    assert.ok(p.attentes.includes(DELAIS_PILE.ligneUpgrade));
    assert.equal(p.parcours.etat.versions.relue, '1.20.0');
    assert.deepEqual(apres(p.journal, 'UPGRADE'), ['STATUS', 'STATUS', 'VERSION', 'START']);
  });

  it('acceptation sur une ligne « Upgrade(status) » : attente, relecture, fini', async () => {
    const p = preparer();
    brancher(
      p,
      '{"command": "Upgrade", "status": 1}\n' +
        '{"command": "Upgrade(status)", "status": 16, "error": 0}\n' +
        '{"command": "Upgrade(status)", "status": 0, "error": 0}\n',
    );
    const fin = verifierConfirme(p);
    const etat = await etape(p.parcours, 'proposition');
    assert.equal(etat.encart.donnees.decision, 'absente');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'fini' });
    assert.equal(p.parcours.etat.versions.relue, '1.20.0');
    assert.equal(p.journal.filter((l) => l === 'DELETE').length, 1);
    assert.ok(p.attentes.includes(1000));
    assert.equal(apres(p.journal, 'UPGRADE').at(-1), 'START');
  });

  // Essai préalable : le second STATUS fait basculer le cœur radio et ne
  // répond souvent qu'à un essai suivant. S'il reste muet, la pile est
  // peut-être arrêtée : pas de START (le FUS travaille peut-être), mais une
  // invitation à relancer la pile par une nouvelle vérification.
  it('STATUS de la relecture muet après un UPGRADE accepté : invitation à relancer', async () => {
    const p = preparer();
    brancher(p, '{"command": "Upgrade", "status": 0}\n', {
      statusApres: (n) => (n === 0 ? LIGNES_STATUS.split('\n')[0] + '\n' : ''),
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'sans-reponse' });
    const suite = apres(p.journal, 'UPGRADE');
    assert.ok(suite.filter((l) => l === 'STATUS').length >= 2);
    assert.ok(!suite.includes('START'));
    assert.ok(!suite.includes('VERSION'));
    assert.equal(p.parcours.etat.etape, 'fini');
    assert.equal(p.parcours.etat.erreur, null);
    assert.equal(p.parcours.etat.message, `${TEXTE_SANS_REPONSE} ${TEXTE_RELANCE_RATEE}`);
  });

  it('erreur 3 sur une ligne « Upgrade(status) » : texte du code, sans START', async () => {
    const p = preparer();
    brancher(
      p,
      '{"command": "Upgrade", "status": 1}\n' +
        '{"command": "Upgrade(status)", "status": 0, "error": 3}\n',
    );
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'erreur', raison: 'installation-ratee' });
    assert.ok(p.parcours.etat.erreur.includes(texteErreurFus(3)));
    assert.deepEqual(apres(p.journal, 'UPGRADE'), []);
  });
});

// Textes que le wiki affiche aujourd hui (relevés sur wiki_steami@main,
// src/components/PileRadio/deroulement.mjs) : avec LIBELLES_WIKI, le paquet
// doit rendre exactement les mêmes octets.
const TEXTES_DU_WIKI = {
  TEXTE_ANNULE:
    "Vérification arrêtée. Le programme de la carte a été remplacé : téléverser l'exemple pour l'essayer.",
  TEXTE_CARTE_PERDUE_PILE:
    'La carte a été déconnectée : la rebrancher, puis cliquer de nouveau sur « Vérifier la pile radio ».',
  TEXTE_CONFIRMATION_VERIFICATION:
    "La vérification remplace le programme de la carte par un programme de lecture, et efface toute la mémoire du programme : MicroPython et ses fichiers compris. La pile radio n'est pas touchée. Après la vérification, téléverser de nouveau l'exemple.",
  TEXTE_DAPLINK_GUIDE:
    'Suivre les étapes ci-dessous pour mettre à jour le DAPLink, puis cliquer de nouveau sur « Vérifier la pile radio ».',
  TEXTE_ECHEC_OPERATEUR:
    "Le programme de lecture de la pile radio n'a pas pu être écrit sur la carte : cliquer de nouveau sur « Vérifier la pile radio ».",
  TEXTE_EMPREINTE_PILE:
    "La pile radio téléchargée depuis le wiki n'est pas celle attendue : rien n'a été effacé sur la carte. Recharger la page, puis cliquer de nouveau sur « Vérifier la pile radio », ou : Installer la pile radio avec DapLink-EasyFlash : voir la page « Pile radio Bluetooth », section « Installer la pile ».",
  TEXTE_EPINGLAGE_PILE_ILLISIBLE:
    'Impossible de lire la version de la pile radio proposée par le wiki : vérifier la connexion à Internet, puis recharger la page.',
  TEXTE_FUS_OCCUPE:
    'Le FUS de la carte est en train de modifier la pile radio : ne pas débrancher la carte, attendre deux minutes, puis cliquer de nouveau sur « Vérifier la pile radio ».',
  TEXTE_FUS_TRAVAILLE:
    "Le FUS de la carte travaille encore après l'installation : ne pas débrancher la carte, attendre quelques minutes, puis cliquer de nouveau sur « Vérifier la pile radio ».",
  TEXTE_INSTALLATION_ANNULEE:
    "Aucune installation n'a eu lieu : la pile radio de la carte n'a pas changé. Le programme de lecture occupe encore la carte : téléverser l'exemple pour l'essayer.",
  TEXTE_MICROPYTHON_OCCUPE:
    'Un programme MicroPython se prépare sur la carte depuis cette page : attendre la fin de sa préparation, puis cliquer de nouveau sur « Vérifier la pile radio ».',
  TEXTE_OPERATEUR_MUET:
    'Le programme de lecture de la pile radio ne répond pas : débrancher puis rebrancher la carte, puis cliquer de nouveau sur « Vérifier la pile radio ».',
  TEXTE_PILE_ABSENTE_APRES:
    "Aucune pile radio n'est lue après l'installation. Cliquer de nouveau sur « Vérifier la pile radio » pour la réinstaller, ou : Installer la pile radio avec DapLink-EasyFlash : voir la page « Pile radio Bluetooth », section « Installer la pile ».",
  TEXTE_PILE_ARRETEE:
    "La pile radio de la carte est arrêtée et ne redémarre pas. Installer la pile radio avec DapLink-EasyFlash : voir la page « Pile radio Bluetooth », section « Installer la pile ». Téléverser ensuite l'exemple.",
  TEXTE_PILE_PEUT_ETRE_ARRETEE:
    "L'installation s'est interrompue après l'effacement de l'ancienne pile : la pile radio est peut-être effacée, ou en place mais arrêtée. Cliquer de nouveau sur « Vérifier la pile radio » pour la relancer ou la réinstaller, ou : Installer la pile radio avec DapLink-EasyFlash : voir la page « Pile radio Bluetooth », section « Installer la pile ».",
  TEXTE_PILE_PEUT_ETRE_EFFACEE:
    "L'installation s'est interrompue après l'effacement de l'ancienne pile : la pile radio est peut-être effacée. Installer la pile radio avec DapLink-EasyFlash : voir la page « Pile radio Bluetooth », section « Installer la pile ».",
  TEXTE_PLUS_TARD:
    "Installation de la pile radio reportée. Le programme de la carte a été remplacé : téléverser l'exemple pour l'essayer.",
  TEXTE_RELANCE_RATEE:
    "Si l'exemple ne démarre pas le BLE, cliquer de nouveau sur « Vérifier la pile radio » pour relancer la pile.",
  TEXTE_SANS_REPONSE:
    "Le programme de lecture ne répond plus après l'installation, ce qui ne veut pas dire qu'elle a échoué. Téléverser l'exemple : s'il démarre le BLE, la pile radio est en place.",
  TEXTE_TELECHARGEMENT_PILE:
    "Impossible de télécharger la pile radio depuis le wiki : rien n'a été effacé sur la carte. Vérifier la connexion à Internet, puis cliquer de nouveau sur « Vérifier la pile radio ».",
  'texteFusRefuse(ancien)':
    "Le FUS de la carte (version 1.1.0) est trop ancien pour ce bouton. Installer la pile radio avec DapLink-EasyFlash : voir la page « Pile radio Bluetooth », section « Installer la pile ». DapLink-EasyFlash met d'abord le FUS à jour vers la version 1.2.0. Téléverser ensuite l'exemple.",
  'texteFusRefuse(recent)':
    "Le FUS de la carte (version 2.0.0) est plus récent que celui que ce bouton sait traiter (1.2). DapLink-EasyFlash v1.4.1 le refuse aussi, et renvoie vers STM32CubeProgrammer par USB, que le wiki ne décrit pas. Rien n'a été installé et la pile radio n'a pas été effacée : mettre la carte de côté, son traitement est à définir. Le programme de la carte a été remplacé : téléverser l'exemple pour l'essayer.",
  'texteFusRefuse(inconnu)':
    "Le FUS de la carte (version 0.0.0) n'est pas reconnu par ce bouton, et DapLink-EasyFlash v1.4.1 le refuse aussi. Rien n'a été installé et la pile radio n'a pas été effacée : mettre la carte de côté, son traitement est à définir. Le programme de la carte a été remplacé : téléverser l'exemple pour l'essayer.",
  texteAJour:
    "La pile radio est à jour (BLE HCI Layer 1.20.0). Téléverser l'exemple pour l'essayer.",
  texteFini: "Pile radio BLE HCI Layer 1.20.0 installée. Téléverser l'exemple pour l'essayer.",
  'texteEchecInstallation(4)':
    "L'installation de la pile radio a échoué : Pas assez de place pour installer l'image, à cause de l'image déjà installée. Installer la pile radio avec DapLink-EasyFlash : voir la page « Pile radio Bluetooth », section « Installer la pile ».",
  texteAutrePile:
    "La carte a la pile radio 1.19.0 après l'installation, et non 1.20.0. Installer la pile radio avec DapLink-EasyFlash : voir la page « Pile radio Bluetooth », section « Installer la pile ».",
};

// Calcule, avec les textes d'un hôte, les mêmes entrées que TEXTES_DU_WIKI.
function textesCalcules(t) {
  const calcules = {};
  for (const [cle, valeur] of Object.entries(t)) {
    if (typeof valeur === 'string') calcules[cle] = valeur;
  }
  calcules['texteFusRefuse(ancien)'] = t.texteFusRefuse(
    { majeur: 1, mineur: 1, sous: 0 },
    'ancien',
  );
  calcules['texteFusRefuse(recent)'] = t.texteFusRefuse(
    { majeur: 2, mineur: 0, sous: 0 },
    'recent',
  );
  calcules['texteFusRefuse(inconnu)'] = t.texteFusRefuse(
    { majeur: 0, mineur: 0, sous: 0 },
    'inconnu',
  );
  calcules.texteAJour = t.texteAJour({ pile: 'BLE HCI Layer', version: '1.20.0' });
  calcules.texteFini = t.texteFini({ pile: 'BLE HCI Layer' }, '1.20.0');
  calcules['texteEchecInstallation(4)'] = t.texteEchecInstallation(4);
  calcules.texteAutrePile = t.texteAutrePile('1.19.0', '1.20.0');
  return calcules;
}

describe('libellés de l hôte', () => {
  it('avec les libellés du wiki, chaque texte est celui que le wiki affiche, octet pour octet', () => {
    assert.deepEqual(textesCalcules(textesPile(LIBELLES_WIKI)), TEXTES_DU_WIKI);
  });

  test('libelles appear in the texts', () => {
    const t = textesPile({ action: 'Préparer' });
    assert.match(t.TEXTE_PILE_PEUT_ETRE_ARRETEE, /de nouveau sur « Préparer »/);
    assert.match(t.TEXTE_CARTE_PERDUE_PILE, /« Préparer »/);
    // Les autres clés gardent leur valeur par défaut.
    assert.ok(t.TEXTE_PILE_PEUT_ETRE_ARRETEE.includes(LIBELLES_PILE.renvoi));
    const autre = textesPile({
      renvoi: 'la notice',
      site: "l'éditeur",
      televerser: 'envoyer',
      programme: 'le programme',
    });
    assert.match(autre.TEXTE_PILE_PEUT_ETRE_EFFACEE, /voir la notice\.$/);
    assert.match(autre.TEXTE_TELECHARGEMENT_PILE, /depuis l'éditeur :/);
    assert.match(autre.TEXTE_PILE_ARRETEE, /Envoyer ensuite le programme\.$/);
    assert.match(
      autre.texteFini({ pile: 'BLE' }, '1.20.0'),
      /Envoyer le programme pour l'essayer\.$/,
    );
    const page = textesPile({ outil: 'cette page' });
    const fus = { majeur: 1, mineur: 1, sous: 0 };
    assert.match(page.texteFusRefuse(fus, 'ancien'), /trop ancien pour cette page\./);
    assert.match(page.texteFusRefuse(fus, 'recent'), /que cette page sait traiter \(1\.2\)/);
    assert.match(page.texteFusRefuse(fus, 'inconnu'), /reconnu par cette page,/);
    assert.ok(!page.texteFusRefuse(fus, 'inconnu').includes('ce bouton'));
  });

  it('libellés absents ou vides : valeurs par défaut neutres', () => {
    assert.deepEqual(LIBELLES_PILE, {
      action: 'relancer la vérification',
      renvoi: 'DapLink-EasyFlash',
      site: 'le site',
      televerser: 'téléverser',
      programme: 'le programme',
      outil: 'ce bouton',
    });
    assert.ok(Object.isFrozen(LIBELLES_PILE));
    assert.deepEqual(textesCalcules(textesPile()), textesCalcules(TEXTES_PILE));
    assert.deepEqual(
      textesCalcules(textesPile({ action: undefined })),
      textesCalcules(TEXTES_PILE),
    );
    assert.match(TEXTES_PILE.TEXTE_CARTE_PERDUE_PILE, /« relancer la vérification »/);
    assert.match(TEXTES_PILE.TEXTE_PILE_PEUT_ETRE_EFFACEE, /voir DapLink-EasyFlash\.$/);
  });

  it('aucun texte par défaut ne nomme le wiki, fonctions comprises', () => {
    for (const [cle, texte] of Object.entries(textesCalcules(TEXTES_PILE))) {
      assert.doesNotMatch(texte, /wiki/i, cle);
    }
  });

  it('le parcours affiche les textes construits avec deps.libelles', async () => {
    const p = preparer({
      libelles: { action: 'Préparer' },
      carte: { flash: () => false },
    });
    p.carte.etat.erreur = null;
    const fin = p.parcours.verifier(ID, p.deps);
    const etat = await etape(p.parcours, 'confirmation-verification');
    assert.equal(etat.encart.donnees.texte, TEXTES_PILE.TEXTE_CONFIRMATION_VERIFICATION);
    p.parcours.confirmer('continuer');
    assert.deepEqual(await fin, { fin: 'erreur', raison: 'echec-operateur' });
    assert.equal(p.parcours.etat.erreur, textesPile({ action: 'Préparer' }).TEXTE_ECHEC_OPERATEUR);
  });
});

describe('mode automatique', () => {
  test('automatique skips the second confirmation', async () => {
    const p = preparer({
      automatique: true,
      operateur: { version: [VERSION_SANS_PILE, VERSION_SANS_PILE, VERSION_FUS] },
      empreinte: async (octets) => {
        p.journal.push('sha256');
        return createHash('sha256').update(Buffer.from(octets)).digest('hex');
      },
    });
    const encarts = [];
    p.parcours.abonner((e) => {
      if (e.encart) encarts.push(e.encart.type);
    });
    assert.deepEqual(await p.parcours.verifier(ID, p.deps), { fin: 'fini' });
    // Aucune question : l'hôte a eu la confirmation de toute la série.
    assert.deepEqual(encarts, []);
    assert.deepEqual(apres(p.journal, 'START'), []);
    const i = p.journal.indexOf(`get ${URLS.installation}`);
    assert.deepEqual(p.journal.slice(i, i + 3), [`get ${URLS.installation}`, 'sha256', 'DELETE']);
  });

  it('automatique : empreinte fausse, ni DELETE ni question, START envoyé', async () => {
    const p = preparer({
      automatique: true,
      operateur: sansPile,
      empreinte: async () => '0'.repeat(64),
    });
    const encarts = [];
    p.parcours.abonner((e) => {
      if (e.encart) encarts.push(e.encart.type);
    });
    assert.deepEqual(await p.parcours.verifier(ID, p.deps), { fin: 'erreur', raison: 'empreinte' });
    assert.deepEqual(encarts, []);
    assert.ok(!p.journal.includes('DELETE'));
    assert.equal(p.journal.at(-1), 'START');
    assert.equal(p.parcours.etat.erreur, TEXTE_EMPREINTE_PILE);
  });

  it('automatique : DAPLink non épinglé, la question du DAPLink reste posée', async () => {
    const p = preparer({
      automatique: true,
      operateur: sansPile,
      carte: { daplink: { numero: 1, date: 20240101 } },
    });
    const fin = p.parcours.verifier(ID, p.deps);
    const etat = await etape(p.parcours, 'daplink');
    assert.equal(etat.encart.type, 'daplink');
    p.parcours.repondre('plus-tard');
    assert.deepEqual(await fin, { fin: 'plus-tard' });
    assert.ok(!p.journal.includes('DELETE'));
  });

  it('sans automatique (défaut) : les deux confirmations restent', async () => {
    const p = preparer({ operateur: sansPile });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.annuler();
    assert.equal((await fin).fin, 'annule');
    assert.ok(!p.journal.includes('DELETE'));
  });
});

describe('carte perdue après DELETE', () => {
  test('board lost after DELETE ends as possibly erased', async () => {
    const p = preparer({
      operateur: {
        ...sansPile,
        supprimer: [
          () => {
            p.carte.etat = { ...p.carte.etat, connectee: false };
            return { command: 'Delete', status: 0 };
          },
        ],
        status: [STATUS_REPOS, new ErreurLecteur(MESSAGE_SANS_CARTE)],
      },
    });
    const fin = verifierConfirme(p);
    await etape(p.parcours, 'proposition');
    p.parcours.confirmer('installer');
    assert.deepEqual(await fin, { fin: 'erreur', raison: 'installation-interrompue' });
    assert.equal(p.parcours.etat.etape, 'erreur');
    assert.match(p.parcours.etat.erreur, /peut-être effacée/);
    assert.equal(p.parcours.etat.erreur, TEXTE_PILE_PEUT_ETRE_EFFACEE);
    // Ni nouvel essai ni START après DELETE.
    assert.deepEqual(apres(p.journal, 'DELETE'), ['STATUS']);
    assert.equal(p.parcours.annuler(), false);
  });
});

describe('état initial (repris de etat.mjs du wiki)', () => {
  it('ETAT_INITIAL_PILE : au repos, rien en cours, figé', () => {
    assert.ok(Object.isFrozen(ETAT_INITIAL_PILE));
    assert.deepEqual(ETAT_INITIAL_PILE, {
      etape: 'repos',
      id: null,
      encart: null,
      message: null,
      erreur: null,
      decompte: null,
      versions: null,
      daplink: null,
    });
    assert.equal(estOccupee(ETAT_INITIAL_PILE), false);
    assert.equal(creerParcoursPile().etat, ETAT_INITIAL_PILE);
  });

  it('repondre est le même que confirmer', () => {
    assert.equal(creerParcoursPile().repondre('continuer'), false);
  });
});

describe('racine du paquet', () => {
  it('estOccupee reste celui de deroulement ; celui de la pile radio est estOccupeePile', async () => {
    const racine = await import('./index.mjs');
    const deroulement = await import('./deroulement.mjs');
    assert.equal(racine.estOccupee, deroulement.estOccupee);
    assert.equal(racine.estOccupeePile, estOccupee);
    assert.equal(racine.creerParcoursPile, creerParcoursPile);
    assert.equal(racine.textesPile, textesPile);
  });
});
