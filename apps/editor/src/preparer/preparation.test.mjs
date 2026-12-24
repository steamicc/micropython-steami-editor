import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { ETAT_INITIAL_PILE, textesPile } from '@steamicc/board-connection/pile-radio';
import { phraseDe } from '../carte/phrases.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { COMMANDE_LECTURE } from './revision.mjs';
import { creerCopiesZone } from './copiesZone.mjs';
import { creerSerie } from './serie.mjs';
import { celluleVersion } from './recapitulatif.mjs';
import { erreurPour } from '@steamicc/board-connection/carte-logique';
import { dire, texteDe } from '@steamicc/board-connection/dits';
import {
  DELAIS_PREPARATION,
  pastillePreparation,
  preparerCarte,
  texteDaplink,
} from './preparation.mjs';

const STEAMI = '0839000000000001';
const AUTRE_STEAMI = '0839000000000002';
const EPINGLES = Object.freeze({
  daplink: { release: '2026-11-29.5', numero: 5, date: 20261129 },
  pile: { version: '1.20.0', secteurs: 20 },
  micropython: { version: 'v0.75.0', url: '/firmware/steami.bin' },
});
const DAPLINK_A_JOUR = { numero: 5, date: 20261129 };
const DAPLINK_ANCIEN = { numero: 3, date: 20261125 };
const RADIO_A_JOUR = { fus: [1, 2, 0], pile: [1, 20, 0] };

function stockage() {
  let contenu = null;
  return {
    lire: () => contenu,
    ecrire: (o) => {
      contenu = o === null ? null : JSON.parse(JSON.stringify(o));
    },
  };
}

// A Storage, for the copies of the zones.
function coffre() {
  const m = new Map();
  return {
    contenu: m,
    getItem: (cle) => m.get(cle) ?? null,
    setItem: (cle, v) => m.set(cle, v),
    removeItem: (cle) => m.delete(cle),
  };
}

// A board: { numeroSerie, daplink, micropython (version, null: none, 'muette'),
// radio ({ fus, pile } or null: MicroPython without it), capteurs, zone (the text of its
// configuration zone), ecriture(apres): what a writing of the zone leaves there, or
// null: the board leaves meanwhile, the zone is empty and the command never ends }.
// journal: what was done to it.
function fausseCarte(options = {}) {
  const c = {
    numeroSerie: STEAMI,
    daplink: DAPLINK_A_JOUR,
    micropython: 'v0.75.0',
    radio: RADIO_A_JOUR,
    flashEchoue: false,
    capteurs: 'V1c',
    zone: '{"rev":131}',
    ecriture: (apres) => apres,
    // Interruptions ignored first: the board starts, after its connection.
    demarrage: 0,
    ...options,
  };
  const journal = { flashs: [], codes: [], interruptions: 0, ecritures: [] };
  const hexa = (texte) => Buffer.from(texte).toString('hex');
  const carte = {
    etat: { connectee: true, erreur: null },
    abonnes: new Set(),
    abonner(fn) {
      carte.abonnes.add(fn);
      return () => carte.abonnes.delete(fn);
    },
    get numeroSerie() {
      return c.numeroSerie;
    },
    async lireVersionDaplink() {
      return c.daplink;
    },
    async flasherFirmware(id, url) {
      journal.flashs.push(url);
      if (c.flashEchoue) {
        const erreurDite = dire('echec', { etape: 'televersement', brut: 'Flash error' });
        Object.assign(carte.etat, { erreur: texteDe(erreurDite), erreurDite });
        return false;
      }
      c.micropython = EPINGLES.micropython.version;
      return true;
    },
  };
  const repl = {
    async interrompre() {
      journal.interruptions += 1;
      if (!carte.etat.connectee) throw new Error('sans carte');
      if (journal.interruptions <= c.demarrage) return false;
      return c.micropython !== null && c.micropython !== 'muette';
    },
    async lireVersion() {
      return c.micropython === 'sans-version' ? null : c.micropython;
    },
    async executer(code, { surSortie } = {}) {
      journal.codes.push(code);
      if (code === COMMANDE_LECTURE) {
        if (c.zone === 'erreur') return { erreur: 'OSError: zone' };
        surSortie(`CAPTEURS ${c.capteurs}\r\nZONE <${hexa(c.zone)}>\r\n`);
        return { erreur: null };
      }
      if (code.includes('clear_config')) {
        const [avant, apres] = [...code.matchAll(/unhexlify\('(.*?)'\)/g)].map((m) => m[1]);
        assert.equal(avant, hexa(c.zone));
        const texte = Buffer.from(apres, 'hex').toString();
        journal.ecritures.push(texte);
        surSortie('EFFACE\r\n');
        c.zone = c.ecriture(texte) ?? '';
        if (c.ecriture(texte) === null) {
          carte.etat.connectee = false;
          for (const fn of carte.abonnes) fn();
          return new Promise(() => {});
        }
        surSortie(`ZONE <${hexa(c.zone)}>\r\n`);
        return { erreur: null };
      }
      if (!c.radio) return { erreur: 'AttributeError: rfcore_fw_version' };
      const t = (v) => `(${v.join(', ')}, 0, 0)`;
      surSortie(`FUS ${t(c.radio.fus)}\r\nPILE ${t(c.radio.pile)}\r\n`);
      return { erreur: null };
    },
    async arreter() {
      return true;
    },
  };
  return { c, carte, repl, journal };
}

// The radio stack parcours, simulated: fin given, and the state it leaves.
function fauxParcours(fin = 'fini', partie = {}) {
  const p = {
    appels: [],
    etat: ETAT_INITIAL_PILE,
    abonner: () => () => {},
    confirmer: () => false,
    async verifier(id, deps) {
      p.appels.push({ id, deps });
      p.etat = { ...ETAT_INITIAL_PILE, ...partie };
      return { fin };
    },
  };
  return p;
}

function preparer(
  f,
  { parcours = fauxParcours(), serie, copies = coffre(), reponses = {}, ...autres } = {},
) {
  const s = serie ?? creerSerie(stockage());
  s.commencer();
  const questions = [];
  const vues = [];
  const deps = {
    carte: f.carte,
    repl: () => f.repl,
    epingles: EPINGLES,
    parcoursPile: parcours,
    depsPile: { urls: { operateur: '/pile-radio/operateur.hex' } },
    serie: s,
    copiesZone: creerCopiesZone(copies),
    attendre: async () => {},
    demander: async (type, donnees) => {
      questions.push({ type, donnees });
      const r = reponses[type];
      return typeof r === 'function' ? r(donnees) : (r ?? 'non');
    },
    changer: (vue) => vues.push(vue),
    ...autres,
  };
  return { serie: s, copies, questions, vues, parcours, resultat: preparerCarte(deps) };
}

test('a board that starts after its connection: read again, up to date, nothing flashed (#281)', async () => {
  const f = fausseCarte({ demarrage: 3 });
  const p = preparer(f);
  const r = await p.resultat;
  assert.equal(r.resultat, 'prete');
  assert.deepEqual(f.journal.flashs, []);
  assert.equal(p.parcours.appels.length, 0);
  assert.equal(r.versionsApres.micropython, 'v0.75.0');
});

test('a board without MicroPython: asked essaisBilan times, then installed', async () => {
  const f = fausseCarte({ micropython: null });
  const attentes = [];
  const p = preparer(f, { attendre: async (ms) => attentes.push(ms) });
  await p.resultat;
  assert.equal(f.journal.flashs.length, 1);
  assert.deepEqual(
    attentes.slice(0, DELAIS_PREPARATION.essaisBilan - 1),
    Array(DELAIS_PREPARATION.essaisBilan - 1).fill(DELAIS_PREPARATION.pauseBilan),
  );
});

const ligne = (serie, numero = STEAMI) => serie.etat.cartes.find((l) => l.numeroSerie === numero);

test('texteDaplink writes the release of a DAPLink version', () => {
  assert.equal(texteDaplink({ numero: 5, date: 20261129 }), '2026-11-29.5');
  assert.equal(texteDaplink(null), null);
});

test('everything up to date: ready without any flash', async () => {
  const f = fausseCarte();
  const p = preparer(f);
  const r = await p.resultat;
  assert.equal(r.resultat, 'prete');
  assert.deepEqual(f.journal.flashs, []);
  assert.equal(p.parcours.appels.length, 0);
  assert.deepEqual(r.versionsApres, {
    daplink: '2026-11-29.5',
    pile: '1.20.0',
    micropython: 'v0.75.0',
    revision: '131',
    pilotes: TEXTES.pilotesSansObjet,
  });
  const l = ligne(p.serie);
  assert.equal(l.resultat, 'prete');
  assert.deepEqual(l.avant, r.versionsApres);
});

test('an older DAPLink: step daplink, nothing else is done while it is not the pinned one', async () => {
  const f = fausseCarte({ daplink: DAPLINK_ANCIEN, micropython: null, radio: null });
  // The teacher goes away: the question ends without a reconnection.
  const p = preparer(f, { reponses: { daplink: 'abandon' } });
  const r = await p.resultat;
  assert.equal(r.resultat, 'inachevee');
  assert.equal(r.etape, 'daplink');
  assert.deepEqual(f.journal.flashs, []);
  assert.equal(p.parcours.appels.length, 0);
  assert.deepEqual(
    p.questions.map((q) => q.type),
    ['daplink'],
  );
  assert.equal(p.questions[0].donnees.release, '2026-11-29.5');
  assert.equal(ligne(p.serie).resultat, 'inachevee');
  assert.equal(ligne(p.serie).etape, 'daplink');
});

test('the same board back after the DAPLink steps: new bilan, then radio stack and MicroPython', async () => {
  const f = fausseCarte({ daplink: DAPLINK_ANCIEN, radio: { fus: [1, 2, 0], pile: [1, 13, 0] } });
  const etapes = [];
  const serie = creerSerie(stockage());
  const noterEtape = serie.noterEtape;
  serie.noterEtape = (n, e) => {
    etapes.push(e);
    noterEtape(n, e);
  };
  const parcours = fauxParcours('fini', {
    etape: 'fini',
    versions: { pile: { version: '1.13.0' }, relue: '1.20.0' },
  });
  const p = preparer(f, {
    serie,
    parcours,
    reponses: {
      daplink: () => {
        f.c.daplink = DAPLINK_A_JOUR;
        return 'reconnectee';
      },
    },
  });
  const r = await p.resultat;
  assert.equal(r.resultat, 'prete');
  assert.deepEqual(etapes, ['daplink', 'pile', 'micropython', 'revision']);
  assert.equal(parcours.appels.length, 1);
  assert.equal(parcours.appels[0].deps.automatique, true);
  assert.equal(parcours.appels[0].deps.carte, f.carte);
  assert.equal(parcours.appels[0].deps.urls.operateur, '/pile-radio/operateur.hex');
  assert.equal(parcours.appels[0].deps.libelles.renvoi, TEXTES.libellesPile.renvoi);
  // The radio stack erases MicroPython: installed again, even if it was up to date.
  assert.deepEqual(f.journal.flashs, ['/firmware/steami.bin']);
  const l = ligne(p.serie);
  assert.equal(l.avant.daplink, '2026-11-25.3');
  assert.equal(l.avant.pile, '1.13.0');
  assert.deepEqual(l.apres, {
    daplink: '2026-11-29.5',
    pile: '1.20.0',
    micropython: 'v0.75.0',
    revision: '131',
    pilotes: TEXTES.pilotesSansObjet,
  });
});

test('another board after the DAPLink steps: the first one stays unfinished at DAPLink, the new one is a new board (Review Focus 2)', async () => {
  const f = fausseCarte({ daplink: DAPLINK_ANCIEN });
  const p = preparer(f, {
    reponses: {
      daplink: () => {
        Object.assign(f.c, { numeroSerie: AUTRE_STEAMI, daplink: DAPLINK_A_JOUR });
        return 'reconnectee';
      },
    },
  });
  const r = await p.resultat;
  assert.equal(r.numeroSerie, AUTRE_STEAMI);
  assert.equal(r.resultat, 'prete');
  const premiere = ligne(p.serie, STEAMI);
  assert.equal(premiere.resultat, 'inachevee');
  assert.equal(premiere.etape, 'daplink');
  const nouvelle = ligne(p.serie, AUTRE_STEAMI);
  assert.equal(nouvelle.resultat, 'prete');
  assert.equal(nouvelle.avant.daplink, '2026-11-29.5');
  assert.deepEqual(f.journal.flashs, []);
});

test('a non-STeaMi after the DAPLink steps: refused, and the first one stays unfinished', async () => {
  const f = fausseCarte({ daplink: DAPLINK_ANCIEN });
  const p = preparer(f, {
    reponses: {
      daplink: () => {
        f.c.numeroSerie = '9900000000000001';
        return 'reconnectee';
      },
    },
  });
  const r = await p.resultat;
  assert.equal(r.resultat, 'refusee');
  assert.equal(p.serie.etat.cartes.length, 1);
  assert.equal(ligne(p.serie).resultat, 'inachevee');
  assert.equal(ligne(p.serie).etape, 'daplink');
});

test('FUS 1.1: set aside, reason DapLink-EasyFlash, nothing done', async () => {
  const f = fausseCarte({ radio: { fus: [1, 1, 0], pile: [1, 13, 0] } });
  const p = preparer(f);
  const r = await p.resultat;
  assert.equal(r.resultat, 'a-mettre-de-cote');
  assert.match(r.raison, /DapLink-EasyFlash/);
  assert.deepEqual(f.journal.flashs, []);
  assert.equal(p.parcours.appels.length, 0);
  assert.equal(ligne(p.serie).resultat, 'a-mettre-de-cote');
});

test('FUS 2.0: set aside', async () => {
  const f = fausseCarte({ radio: { fus: [2, 0, 0], pile: [1, 20, 0] } });
  const r = await preparer(f).resultat;
  assert.equal(r.resultat, 'a-mettre-de-cote');
  assert.doesNotMatch(r.raison, /DapLink-EasyFlash/);
  assert.match(r.raison, /2\.0\.0/);
  assert.deepEqual(f.journal.flashs, []);
});

test('an older DAPLink comes first, even with a FUS to set aside', async () => {
  const f = fausseCarte({ daplink: DAPLINK_ANCIEN, radio: { fus: [1, 1, 0], pile: [1, 13, 0] } });
  const p = preparer(f, { reponses: { daplink: 'abandon' } });
  const r = await p.resultat;
  assert.equal(r.resultat, 'inachevee');
  assert.equal(r.etape, 'daplink');
});

test('FUS too old found by the parcours (MicroPython absent): set aside, DapLink-EasyFlash', async () => {
  const f = fausseCarte({ micropython: null });
  const parcours = fauxParcours('fus', {
    etape: 'erreur',
    erreur: 'Le FUS de la carte (version 1.1.0) est trop ancien…',
    versions: { pile: { version: '1.13.0' }, fus: { majeur: 1, mineur: 1, sous: 0 } },
  });
  const r = await preparer(f, { parcours }).resultat;
  assert.equal(r.resultat, 'a-mettre-de-cote');
  assert.match(r.raison, /DapLink-EasyFlash/);
});

test('a radio stack installed: MicroPython is always installed after it', async () => {
  const f = fausseCarte({ radio: { fus: [1, 2, 0], pile: [1, 13, 0] } });
  const parcours = fauxParcours('fini', { etape: 'fini', versions: { relue: '1.20.0' } });
  const p = preparer(f, { parcours });
  const r = await p.resultat;
  assert.equal(r.resultat, 'prete');
  assert.equal(parcours.appels.length, 1);
  assert.deepEqual(f.journal.flashs, ['/firmware/steami.bin']);
  assert.equal(r.versionsApres.pile, '1.20.0');
});

test('MicroPython silent: the radio is unknown, the parcours reads it, then MicroPython is installed', async () => {
  const f = fausseCarte({ micropython: 'muette' });
  const parcours = fauxParcours('a-jour', {
    etape: 'a-jour',
    versions: { pile: { version: '1.20.0', secteurs: 20 } },
  });
  const p = preparer(f, { parcours });
  const r = await p.resultat;
  assert.equal(r.resultat, 'prete');
  assert.equal(parcours.appels.length, 1);
  assert.ok(!f.journal.codes.some((code) => code.includes('rfcore')));
  assert.deepEqual(f.journal.flashs, ['/firmware/steami.bin']);
  assert.equal(r.versionsApres.pile, '1.20.0');
  // Read by the parcours before it changes anything: the version before.
  assert.equal(ligne(p.serie).avant.pile, '1.20.0');
  assert.equal(ligne(p.serie).avant.micropython, TEXTES.versionAbsente);
});

test('MicroPython without stm.rfcore_fw_version: the parcours reads the radio', async () => {
  const f = fausseCarte({ radio: null });
  const parcours = fauxParcours('a-jour', {
    etape: 'a-jour',
    versions: { pile: { version: '1.20.0', secteurs: 20 } },
  });
  const r = await preparer(f, { parcours }).resultat;
  assert.equal(r.resultat, 'prete');
  assert.equal(parcours.appels.length, 1);
});

test('an older MicroPython only: installed, no radio stack parcours', async () => {
  const f = fausseCarte({ micropython: 'v0.50.0' });
  const p = preparer(f);
  const r = await p.resultat;
  assert.equal(r.resultat, 'prete');
  assert.equal(p.parcours.appels.length, 0);
  assert.deepEqual(f.journal.flashs, ['/firmware/steami.bin']);
  assert.equal(ligne(p.serie).avant.micropython, 'v0.50.0');
  assert.equal(ligne(p.serie).apres.micropython, 'v0.75.0');
});

test('board lost after DELETE: failure with « peut-être effacée », never ready (Review Focus 1)', async () => {
  const f = fausseCarte({ radio: { fus: [1, 2, 0], pile: [1, 13, 0] } });
  const texte =
    'L’installation s’est interrompue après l’effacement de l’ancienne pile : la pile radio est peut-être effacée.';
  const parcours = fauxParcours('erreur', { etape: 'erreur', erreur: texte });
  parcours.verifier = async (id, deps) => {
    parcours.appels.push({ id, deps });
    f.carte.etat.connectee = false;
    parcours.etat = { ...ETAT_INITIAL_PILE, etape: 'erreur', erreur: texte };
    return { fin: 'erreur', raison: 'installation-interrompue' };
  };
  const p = preparer(f, { parcours });
  const r = await p.resultat;
  assert.equal(r.resultat, 'echec');
  assert.match(r.raison, /peut-être effacée/);
  assert.equal(r.etape, 'pile');
  assert.deepEqual(f.journal.flashs, []);
  assert.equal(ligne(p.serie).resultat, 'echec');
  // The board unplugged afterwards does not turn it into « inachevée ».
  p.serie.carteQuittee(STEAMI);
  assert.equal(ligne(p.serie).resultat, 'echec');
});

test('a parcours that ends without an answer after the install is not « prête »', async () => {
  const f = fausseCarte({ radio: { fus: [1, 2, 0], pile: [1, 13, 0] } });
  // 'sans-reponse' also sets etat.etape to 'fini'.
  const parcours = fauxParcours('sans-reponse', {
    etape: 'fini',
    message: 'Le programme de lecture ne répond plus après l’installation…',
  });
  const r = await preparer(f, { parcours }).resultat;
  assert.equal(r.resultat, 'echec');
  assert.match(r.raison, /ne répond plus/);
  assert.deepEqual(f.journal.flashs, []);
});

test('a DAPLink question from the parcours is answered « annuler » (never left waiting)', async () => {
  const f = fausseCarte({ radio: { fus: [1, 2, 0], pile: [1, 13, 0] } });
  const parcours = fauxParcours();
  const reponses = [];
  let abonne = null;
  parcours.abonner = (fn) => {
    abonne = fn;
    return () => {
      abonne = null;
    };
  };
  parcours.confirmer = (choix) => {
    reponses.push(choix);
    return true;
  };
  parcours.verifier = async () => {
    abonne?.({ ...ETAT_INITIAL_PILE, etape: 'daplink', encart: { type: 'daplink' } });
    parcours.etat = { ...ETAT_INITIAL_PILE, etape: 'repos', message: 'Vérification arrêtée.' };
    return { fin: 'annule' };
  };
  const r = await preparer(f, { parcours }).resultat;
  assert.deepEqual(reponses, ['annuler']);
  assert.equal(r.resultat, 'echec');
  assert.equal(abonne, null);
});

test('forcer: the radio step is entered even when the bilan says up to date', async () => {
  const f = fausseCarte();
  const parcours = fauxParcours('fini', { etape: 'fini', versions: { relue: '1.20.0' } });
  const r = await preparer(f, { parcours, forcer: true }).resultat;
  assert.equal(r.resultat, 'prete');
  assert.equal(parcours.appels.length, 1);
  assert.equal(parcours.appels[0].deps.forcer, true);
  assert.deepEqual(f.journal.flashs, ['/firmware/steami.bin']);
});

test('a serial number without 0839: refused « carte non STeaMi », not in the series (Review Focus 5)', async () => {
  const f = fausseCarte({ numeroSerie: '9900000000000001' });
  const p = preparer(f);
  const r = await p.resultat;
  assert.equal(r.resultat, 'refusee');
  assert.match(r.raison, /carte non STeaMi/);
  assert.equal(p.serie.etat.cartes.length, 0);
  assert.equal(f.journal.interruptions, 0);
  assert.deepEqual(f.journal.flashs, []);
});

test('a board already ready: asked, kept as it is unless restarted', async () => {
  const serie = creerSerie(stockage());
  serie.carteBranchee(STEAMI);
  serie.noterResultat(STEAMI, { resultat: 'prete' });
  serie.carteQuittee(STEAMI);
  const f = fausseCarte({ micropython: 'v0.50.0' });
  const p = preparer(f, { serie });
  const r = await p.resultat;
  assert.equal(r.resultat, 'deja-preparee');
  assert.deepEqual(
    p.questions.map((q) => q.type),
    ['deja-preparee'],
  );
  assert.deepEqual(f.journal.flashs, []);
  assert.equal(f.journal.interruptions, 0);

  const g = fausseCarte({ micropython: 'v0.50.0' });
  const q = preparer(g, { serie, reponses: { 'deja-preparee': 'recommencer' } });
  assert.equal((await q.resultat).resultat, 'prete');
  assert.deepEqual(g.journal.flashs, ['/firmware/steami.bin']);
});

test('MicroPython flash failed: failure with the reason; unplugged: unfinished at MicroPython', async () => {
  const f = fausseCarte({ micropython: 'v0.50.0', flashEchoue: true });
  const r = await preparer(f).resultat;
  assert.equal(r.resultat, 'echec');
  assert.match(r.raison, /^L’installation de MicroPython a échoué : .* \(Flash error\)$/);

  const g = fausseCarte({ micropython: 'v0.50.0' });
  g.carte.flasherFirmware = async () => {
    g.carte.etat.connectee = false;
    return false;
  };
  const p = preparer(g);
  const s = await p.resultat;
  assert.equal(s.resultat, 'inachevee');
  assert.equal(s.etape, 'micropython');
  assert.equal(ligne(p.serie).resultat, 'inachevee');
  assert.equal(ligne(p.serie).etape, 'micropython');
});

test('the reasons of a failure are in the words of the editor', async () => {
  const f = fausseCarte({ micropython: 'v0.50.0' });
  const r = await preparer(f, {
    installerFirmware: async () => {
      throw erreurPour(dire('flash-en-cours'), 'flash-en-cours');
    },
  }).resultat;
  assert.equal(r.raison, 'Installation en cours : attendre la fin, puis réessayer.');

  const partie = dire('empreinte-bibliotheque', { bibliotheque: 'apds9960', nom: 'a.mpy' });
  const casser = async () => {
    throw erreurPour(partie, 'telechargement');
  };
  const attendue = TEXTES.raisonPilotes(phraseDe(partie, ''));
  assert.match(attendue, /n’est pas celui attendu/);
  const g = avecPilotes(fausseCarte());
  assert.equal((await preparer(g, { pilotes: casser }).resultat).raison, attendue);
  // Asking the board its revision.
  g.repl.estV1ab = casser;
  assert.equal((await preparer(g, { pilotes: casser }).resultat).raison, attendue);
});

test('MicroPython silent after its installation: failure', async () => {
  const f = fausseCarte({ micropython: 'v0.50.0' });
  f.carte.flasherFirmware = async () => {
    f.c.micropython = 'muette';
    return true;
  };
  const r = await preparer(f).resultat;
  assert.equal(r.resultat, 'echec');
  assert.equal(r.etape, 'micropython');
});

test('the view is told of each step, and of the installations (no unplugging)', async () => {
  const f = fausseCarte({ radio: { fus: [1, 2, 0], pile: [1, 13, 0] } });
  const parcours = fauxParcours('fini', { etape: 'fini', versions: { relue: '1.20.0' } });
  const p = preparer(f, { parcours });
  await p.resultat;
  const installations = p.vues.filter((v) => v.installation).map((v) => v.etape);
  assert.ok(installations.includes('pile'));
  assert.ok(installations.includes('micropython'));
  const derniere = p.vues.at(-1);
  assert.equal(derniere.installation, false);
  assert.equal(derniere.etape, 'fini');
  assert.equal(derniere.lignes.daplink.etat, 'a-jour');
  assert.equal(derniere.lignes.pile.etat, 'fait');
  assert.equal(derniere.lignes.micropython.etat, 'fait');
});

test('installerFirmware installs MicroPython; the parcours gets the board as it is', async () => {
  const f = fausseCarte({ radio: { fus: [1, 2, 0], pile: [1, 13, 0] } });
  const installes = [];
  const parcours = fauxParcours('fini', { etape: 'fini', versions: { relue: '1.20.0' } });
  const r = await preparer(f, {
    parcours,
    installerFirmware: async (id, url) => {
      installes.push(url);
      f.c.micropython = 'v0.75.0';
      return true;
    },
  }).resultat;
  assert.equal(r.resultat, 'prete');
  assert.deepEqual(installes, ['/firmware/steami.bin']);
  assert.deepEqual(f.journal.flashs, []);
  assert.equal(parcours.appels[0].deps.carte, f.carte);
});

test('a newer radio stack than the pinned one: not « à jour », the parcours decides (review I1)', async () => {
  const f = fausseCarte({ radio: { fus: [1, 2, 0], pile: [1, 21, 0] } });
  const parcours = fauxParcours('fini', { etape: 'fini', versions: { relue: '1.20.0' } });
  const p = preparer(f, { parcours });
  const r = await p.resultat;
  assert.equal(parcours.appels.length, 1);
  assert.equal(r.resultat, 'prete');
  assert.equal(r.versionsApres.pile, '1.20.0');
  const bilan = p.vues.find((v) => v.lignes.pile.version === '1.21.0');
  assert.equal(bilan.lignes.pile.etat, 'a-mettre-a-jour');
  assert.ok(
    p.vues.every((v) => !(v.lignes.pile.etat === 'a-jour' && v.lignes.pile.version === '1.21.0')),
  );
});

test('versions « après » on failures are only the ones read (review I3)', async () => {
  // Radio stack failed after DELETE: stack and MicroPython unknown.
  const f = fausseCarte({ radio: { fus: [1, 2, 0], pile: [1, 13, 0] } });
  const parcours = fauxParcours('erreur', { etape: 'erreur', erreur: 'peut-être effacée' });
  const p = preparer(f, { parcours });
  const r = await p.resultat;
  assert.deepEqual(r.versionsApres, {
    daplink: '2026-11-29.5',
    pile: null,
    micropython: null,
    revision: null,
    pilotes: null,
  });
  assert.deepEqual(ligne(p.serie).apres, {
    daplink: '2026-11-29.5',
    pile: null,
    micropython: null,
    revision: null,
    pilotes: null,
  });

  // FUS refused by the parcours: the stack read is kept, MicroPython is gone.
  const g = fausseCarte({ micropython: null });
  const fus = fauxParcours('fus', {
    etape: 'erreur',
    versions: { pile: { version: '1.13.0' }, fus: { majeur: 1, mineur: 1, sous: 0 } },
  });
  const s = await preparer(g, { parcours: fus }).resultat;
  assert.deepEqual(s.versionsApres, {
    daplink: '2026-11-29.5',
    pile: '1.13.0',
    micropython: null,
    revision: null,
    pilotes: null,
  });

  // MicroPython flash failed: MicroPython unknown, the stack untouched.
  const h = fausseCarte({ micropython: 'v0.50.0', flashEchoue: true });
  const t = await preparer(h).resultat;
  assert.deepEqual(t.versionsApres, {
    daplink: '2026-11-29.5',
    pile: '1.20.0',
    micropython: null,
    revision: null,
    pilotes: null,
  });
});

test('a DAPLink unreadable once is read again before the MAINTENANCE steps (review m3)', async () => {
  const f = fausseCarte();
  let lectures = 0;
  f.carte.lireVersionDaplink = async () => (++lectures === 1 ? null : DAPLINK_A_JOUR);
  const p = preparer(f);
  const r = await p.resultat;
  assert.equal(r.resultat, 'prete');
  assert.equal(lectures, 2);
  assert.deepEqual(p.questions, []);
});

test('no pinned radio stack: failure, nothing done (review m4)', async () => {
  const f = fausseCarte({ micropython: null });
  const r = await preparer(f, { epingles: { ...EPINGLES, pile: null } }).resultat;
  assert.equal(r.resultat, 'echec');
  assert.deepEqual(f.journal.flashs, []);
});

test('screen left (abandon): the run stops before the next step, board unfinished (review I2)', async () => {
  const f = fausseCarte({ radio: { fus: [1, 2, 0], pile: [1, 13, 0] } });
  const p = preparer(f, { abandon: () => true });
  const r = await p.resultat;
  assert.equal(r.resultat, 'inachevee');
  assert.equal(p.parcours.appels.length, 0);
  assert.deepEqual(f.journal.flashs, []);
  assert.equal(ligne(p.serie).resultat, 'inachevee');
});

test('a board already in the summary as « échec » is resumed, and the view says so', async () => {
  const serie = creerSerie(stockage());
  serie.carteBranchee(STEAMI);
  serie.noterResultat(STEAMI, { resultat: 'echec', raison: 'coupure' });
  serie.carteQuittee(STEAMI);
  const f = fausseCarte();
  const p = preparer(f, { serie });
  const r = await p.resultat;
  assert.equal(r.resultat, 'prete');
  assert.deepEqual(p.questions, []);
  assert.equal(p.vues.at(-1).deja.resultat, 'echec');
  assert.equal(p.vues.at(-1).deja.raison, 'coupure');
});

test('the texts of the parcours shown by this screen: the name is not said twice, and the apostrophes are typographic (final review M-1)', async () => {
  const textes = textesPile(TEXTES.libellesPile);
  const texte = textes.texteEchecInstallation(0x05);
  assert.doesNotMatch(texte, /DapLink-EasyFlash : voir DapLink-EasyFlash/);
  assert.match(
    texte,
    /avec DapLink-EasyFlash : voir la page « Pile radio » du wiki STeaMi \(https:\/\/wiki.steami.cc\/docs\/software\/preparer\/pile-radio\/\)\./,
  );
  const f = fausseCarte({ radio: { fus: [1, 2, 0], pile: [1, 13, 0] } });
  const parcours = fauxParcours('erreur', { etape: 'erreur', erreur: texte });
  const p = preparer(f, { parcours });
  const r = await p.resultat;
  assert.equal(r.resultat, 'echec');
  assert.match(r.raison, /^L’installation de la pile radio a échoué/);
  assert.doesNotMatch(r.raison, /\p{L}'\p{L}/u);
  assert.equal(ligne(p.serie).raison, r.raison);
});

test('a parcours that refuses at once (« occupe »): the reason is not the one of the last board (final review M-4)', async () => {
  const f = fausseCarte({ radio: { fus: [1, 2, 0], pile: [1, 13, 0] } });
  // The state left by the parcours of another board.
  const parcours = fauxParcours('occupe', { etape: 'erreur', erreur: 'Erreur d’une autre carte.' });
  const r = await preparer(f, { parcours }).resultat;
  assert.equal(r.resultat, 'echec');
  assert.equal(r.raison, TEXTES.raisonPileOccupee);
});

test('a board unplugged during the radio stack step, before DELETE: « inachevée : pile radio » (final review M-5)', async () => {
  for (const [raison, erreurCarte] of [
    ['carte-perdue', null],
    ['connexion', 'La carte ne répond plus.'],
    // The transfer that failed said so before the board was known to be gone.
    ['transfert', 'La carte a été débranchée ou elle est utilisée par un autre onglet.'],
  ]) {
    const f = fausseCarte({ radio: { fus: [1, 2, 0], pile: [1, 13, 0] } });
    const parcours = fauxParcours();
    parcours.verifier = async (id, deps) => {
      parcours.appels.push({ id, deps });
      f.carte.etat.connectee = false;
      f.carte.etat.erreur = erreurCarte;
      const erreur = erreurCarte ?? textesPile(deps.libelles).TEXTE_CARTE_PERDUE_PILE;
      parcours.etat = { ...ETAT_INITIAL_PILE, etape: 'erreur', erreur };
      return { fin: 'erreur', raison };
    };
    const p = preparer(f, { parcours });
    const r = await p.resultat;
    assert.equal(r.resultat, 'inachevee');
    assert.equal(r.etape, 'pile');
    assert.equal(ligne(p.serie).resultat, 'inachevee');
    assert.deepEqual(f.journal.flashs, []);
  }
});

test('forcer at the same versions: the summary says « réinstallée », not « inchangée » (V1c test)', async () => {
  const f = fausseCarte();
  const parcours = fauxParcours('fini', { etape: 'fini', versions: { relue: '1.20.0' } });
  const p = preparer(f, { parcours, forcer: true });
  const r = await p.resultat;
  assert.equal(r.resultat, 'prete');
  const l = ligne(p.serie);
  assert.deepEqual(l.installees, ['pile', 'micropython']);
  assert.equal(celluleVersion(l, 'pile'), '1.20.0 → 1.20.0 (réinstallée)');
  assert.equal(celluleVersion(l, 'micropython'), 'v0.75.0 → v0.75.0 (réinstallée)');
  assert.equal(celluleVersion(l, 'daplink'), '2026-11-29.5 (inchangée)');
});

test('a board up to date: nothing installed, « inchangée »', async () => {
  const p = preparer(fausseCarte());
  await p.resultat;
  assert.deepEqual(ligne(p.serie).installees, []);
  assert.equal(celluleVersion(ligne(p.serie), 'pile'), '1.20.0 (inchangée)');
});

test('« Laisser telle quelle »: the lines say what was so at its preparation (V1c test)', async () => {
  const serie = creerSerie(stockage());
  serie.carteBranchee(STEAMI);
  serie.noterResultat(STEAMI, {
    resultat: 'prete',
    versionsApres: { daplink: '2026-11-29.5', pile: '1.20.0', micropython: 'v0.75.0' },
  });
  serie.carteQuittee(STEAMI);
  const p = preparer(fausseCarte(), { serie, reponses: { 'deja-preparee': 'garder' } });
  await p.resultat;
  const derniere = p.vues.at(-1);
  assert.equal(derniere.resultat, 'deja-preparee');
  assert.deepEqual(derniere.lignes, {
    daplink: { etat: 'retenu', version: '2026-11-29.5' },
    pile: { etat: 'retenu', version: '1.20.0' },
    micropython: { etat: 'retenu', version: 'v0.75.0' },
    // Prepared before the revision was looked at.
    revision: { etat: 'non-lue', version: null },
    pilotes: { etat: 'non-lue', version: null },
  });
});

test('MicroPython absent (another program): « absent » before, the stack read by the parcours is the one before (issue #81)', async () => {
  const f = fausseCarte({ micropython: 'muette' });
  const parcours = fauxParcours('fini', {
    etape: 'fini',
    versions: { pile: { version: '1.13.0' }, relue: '1.20.0' },
  });
  const p = preparer(f, { parcours });
  const r = await p.resultat;
  assert.equal(r.resultat, 'prete');
  const l = ligne(p.serie);
  assert.deepEqual(l.avant, {
    daplink: '2026-11-29.5',
    pile: '1.13.0',
    micropython: TEXTES.versionAbsente,
    revision: '131',
    pilotes: TEXTES.pilotesSansObjet,
  });
  assert.equal(celluleVersion(l, 'pile'), '1.13.0 → 1.20.0');
  assert.equal(celluleVersion(l, 'micropython'), `${TEXTES.versionAbsente} → v0.75.0`);
  const bilan = p.vues.find((v) => v.lignes?.micropython?.etat === 'a-installer');
  assert.deepEqual(bilan.lignes.micropython, {
    etat: 'a-installer',
    version: TEXTES.versionAbsente,
  });
});

test('the stack read by the parcours is shown as soon as it is read, during its install (issue #81)', async () => {
  const f = fausseCarte({ micropython: 'muette' });
  const parcours = fauxParcours('fini', {
    etape: 'fini',
    versions: { pile: { version: '1.13.0' }, relue: '1.20.0' },
  });
  let abonne = null;
  parcours.abonner = (fn) => {
    abonne = fn;
    return () => {
      abonne = null;
    };
  };
  let pendant = null;
  const verifier = parcours.verifier;
  parcours.verifier = async (id, deps) => {
    abonne?.({
      ...ETAT_INITIAL_PILE,
      etape: 'ecriture',
      versions: { pile: { version: '1.13.0' } },
    });
    pendant = { avant: ligne(p.serie).avant.pile, vue: p.vues.at(-1) };
    return verifier(id, deps);
  };
  const p = preparer(f, { parcours });
  await p.resultat;
  assert.equal(pendant.avant, '1.13.0');
  assert.deepEqual(pendant.vue.lignes.pile, { etat: 'en-cours', version: '1.13.0' });
});

test('a stack already known from the bilan is kept as the one before (issue #81)', async () => {
  const f = fausseCarte({ radio: { fus: [1, 2, 0], pile: [1, 13, 0] } });
  const parcours = fauxParcours('fini', {
    etape: 'fini',
    versions: { pile: { version: '9.9.9' }, relue: '1.20.0' },
  });
  const p = preparer(f, { parcours });
  await p.resultat;
  assert.equal(ligne(p.serie).avant.pile, '1.13.0');
  assert.equal(ligne(p.serie).avant.micropython, 'v0.75.0');
});

test('the header pill says the radio stack is installed during its step, whatever the board says (issue #81)', () => {
  const pile = { etape: 'pile', installation: true };
  assert.deepEqual(pastillePreparation(pile, 'televersement'), {
    classe: 'televersement',
    texte: TEXTES.installationPile,
  });
  assert.deepEqual(pastillePreparation(pile, 'connectee'), {
    classe: 'televersement',
    texte: TEXTES.installationPile,
  });
  assert.deepEqual(
    pastillePreparation({ etape: 'micropython', installation: true }, 'televersement'),
    {
      classe: 'televersement',
      texte: TEXTES.etatsCarte.televersement,
    },
  );
  assert.deepEqual(pastillePreparation({ etape: 'pile', installation: false }, 'connectee'), {
    classe: 'connectee',
    texte: TEXTES.etatsCarte.connectee,
  });
  assert.deepEqual(pastillePreparation(null, 'deconnectee'), {
    classe: 'deconnectee',
    texte: TEXTES.etatsCarte.deconnectee,
  });
});

test('a parcours that refuses at once (« occupe »): its old state is never the stack before (review of #81)', async () => {
  const f = fausseCarte({ micropython: 'muette' });
  const parcours = fauxParcours('occupe', {
    etape: 'repos',
    versions: { pile: { version: '1.13.0' }, relue: '1.20.0' },
  });
  const p = preparer(f, { parcours });
  await p.resultat;
  assert.equal(ligne(p.serie).avant.pile, null);
});

// --- The revision code (revision.mjs) -----------------------------------------

test('a V1c without a code: written at the end, the rest of the zone kept as it is', async () => {
  const f = fausseCarte({ zone: '{"name":"Éa","tc":{"bme":{"g":1.0,"o":-0.50}}}' });
  const p = preparer(f);
  const r = await p.resultat;
  assert.equal(r.resultat, 'prete');
  assert.equal(r.raison, null);
  assert.equal(f.c.zone, '{"rev":131,"name":"Éa","tc":{"bme":{"g":1.0,"o":-0.50}}}');
  const l = ligne(p.serie);
  assert.equal(l.avant.revision, 'aucune');
  assert.equal(l.apres.revision, '131');
  assert.deepEqual(l.installees, ['revision']);
  assert.equal(p.copies.contenu.size, 0);
  // « Do not unplug » while it is written only.
  const pendant = p.vues.filter((v) => v.installation);
  assert.deepEqual([...new Set(pendant.map((v) => v.lignes.revision.etat))], ['ecriture']);
  assert.equal(p.vues.at(-1).installation, false);
  assert.deepEqual(p.vues.at(-1).lignes.revision, { etat: 'ecrite', version: '131' });
});

test('a board that already has the code of its sensors: nothing is written', async () => {
  const f = fausseCarte({ zone: '{"rev":130}' });
  const p = preparer(f);
  assert.equal((await p.resultat).resultat, 'prete');
  assert.deepEqual(f.journal.ecritures, []);
  assert.deepEqual(p.vues.at(-1).lignes.revision, { etat: 'a-jour', version: '130' });
});

test('nothing to write, something to tell: the board is ready, with a note', async () => {
  for (const [options, note, version] of [
    [{ capteurs: 'V1ab', zone: '' }, TEXTES.revisionV1ab, 'aucune'],
    [{ zone: '{"rev":111}' }, TEXTES.revisionContraire('111'), '111'],
    [{ zone: 'board_rev=3' }, TEXTES.revisionIllisible, null],
    [{ zone: 'erreur' }, TEXTES.revisionNonLue, null],
  ]) {
    const f = fausseCarte(options);
    const p = preparer(f);
    const r = await p.resultat;
    assert.equal(r.resultat, 'prete');
    assert.equal(r.raison, note);
    assert.deepEqual(f.journal.ecritures, []);
    assert.equal(ligne(p.serie).raison, note);
    assert.deepEqual(p.vues.at(-1).lignes.revision, { etat: 'signalee', version });
  }
});

test('unplugged while the zone is erased: unfinished, and its settings come back (Review Focus)', async () => {
  const depot = stockage();
  const f = fausseCarte({ zone: '{"name":"A"}' });
  f.c.ecriture = () => null;
  const copies = coffre();
  const p = preparer(f, { copies, serie: creerSerie(depot) });
  const r = await p.resultat;
  assert.equal(r.resultat, 'inachevee');
  assert.equal(r.etape, 'revision');
  assert.equal(ligne(p.serie).avant.revision, 'aucune');
  assert.equal(p.vues.at(-1).installation, false);
  assert.equal(f.carte.abonnes.size, 0);
  // The page was even loaded again meanwhile.
  f.carte.etat.connectee = true;
  f.c.ecriture = (apres) => apres;
  const q = preparer(f, { copies, serie: creerSerie(depot) });
  assert.equal((await q.resultat).resultat, 'prete');
  assert.equal(f.c.zone, '{"rev":131,"name":"A"}');
  assert.equal(copies.contenu.size, 0);
});

test('the writing fails twice: a failure, the settings are kept for the next time', async () => {
  const f = fausseCarte({ zone: '{"name":"A"}', ecriture: (apres) => apres.slice(0, 5) });
  const p = preparer(f);
  const r = await p.resultat;
  assert.equal(r.resultat, 'echec');
  assert.equal(r.raison, TEXTES.raisonRevision);
  assert.equal(f.journal.ecritures.length, 2);
  f.c.ecriture = (apres) => apres;
  // « Nouvelle série » meanwhile: the copy is not in the summary.
  const q = preparer(f, { copies: p.copies });
  assert.equal((await q.resultat).resultat, 'prete');
  assert.equal(f.c.zone, '{"rev":131,"name":"A"}');
});

test('the screen left before the writing: nothing is written, unfinished', async () => {
  const f = fausseCarte({ zone: '{"name":"A"}' });
  const p = preparer(f, {
    abandon: () => f.journal.codes.includes(COMMANDE_LECTURE),
  });
  const r = await p.resultat;
  assert.equal(r.resultat, 'inachevee');
  assert.equal(r.etape, 'revision');
  assert.equal(f.c.zone, '{"name":"A"}');
  assert.equal(p.copies.contenu.size, 0);
});

// --- The drivers of the V1a and V1b boards -------------------------------------------

const SHA_PILOTE = createHash('sha256')
  .update(new Uint8Array([1]))
  .digest('hex');
// The `dependances` of one driver, as bibliotheques.mjs gives them.
const PILOTES = [
  {
    nom: 'wsen_pads',
    condition: 'v1ab',
    fichiers: [
      { nom: 'wsen_pads/device.mpy', sha256: SHA_PILOTE, lire: async () => new Uint8Array([1]) },
    ],
  },
];

// The board of fausseCarte, answering estV1ab (true, false, null, or an Error) and
// holding the files of /flash/lib (name -> sha256).
function avecPilotes(f, { v1ab = true, presents = {}, debrancheeEnEcrivant = false } = {}) {
  f.journal.questions = 0;
  f.journal.fichiers = [];
  f.repl.estV1ab = async () => {
    f.journal.questions += 1;
    if (v1ab instanceof Error) throw v1ab;
    return v1ab;
  };
  f.repl.empreintesLib = async (noms) =>
    Object.fromEntries(noms.map((n) => [n, presents[n] ?? null]));
  f.repl.ecrireFichier = async (chemin) => {
    if (debrancheeEnEcrivant) {
      f.carte.etat.connectee = false;
      throw new Error('carte débranchée');
    }
    f.journal.fichiers.push(chemin);
  };
  return f;
}

test('no driver served (the firmware holds them): « sans objet », the board is not asked', async () => {
  const f = avecPilotes(fausseCarte());
  const p = preparer(f);
  const r = await p.resultat;
  assert.equal(r.resultat, 'prete');
  assert.equal(f.journal.questions, 0);
  assert.deepEqual(p.vues.at(-1).lignes.pilotes, { etat: 'sans-objet', version: null });
  assert.equal(celluleVersion(ligne(p.serie), 'pilotes'), TEXTES.pilotesSansObjet);
});

test('a V1c: asked once, nothing downloaded nor written, « sans objet »', async () => {
  const f = avecPilotes(fausseCarte(), { v1ab: false });
  let lus = 0;
  const p = preparer(f, { pilotes: async () => (lus++, PILOTES) });
  const r = await p.resultat;
  assert.equal(r.resultat, 'prete');
  assert.equal(f.journal.questions, 1);
  assert.equal(lus, 0, 'the index is not read for a V1c');
  assert.deepEqual(f.journal.fichiers, []);
  assert.equal(r.versionsApres.pilotes, TEXTES.pilotesSansObjet);
});

test('a firmware without is_v1ab (it has the drivers): « sans objet »', async () => {
  const f = avecPilotes(fausseCarte(), { v1ab: null });
  const r = await preparer(f, { pilotes: async () => PILOTES }).resultat;
  assert.equal(r.resultat, 'prete');
  assert.deepEqual(f.journal.fichiers, []);
});

test('a V1b: the missing drivers are installed, the board must not be unplugged meanwhile', async () => {
  const f = avecPilotes(fausseCarte({ capteurs: 'V1ab', zone: '{}' }));
  const p = preparer(f, { pilotes: async () => PILOTES });
  const r = await p.resultat;
  assert.equal(r.resultat, 'prete', r.raison);
  assert.deepEqual(f.journal.fichiers, ['/flash/lib/wsen_pads/device.mpy']);
  assert.deepEqual(p.vues.at(-1).lignes.pilotes, { etat: 'installes', version: 'v0.75.0' });
  assert.ok(p.vues.some((v) => v.etape === 'pilotes' && v.installation));
  const l = ligne(p.serie);
  assert.deepEqual(l.installees.includes('pilotes'), true);
  assert.equal(celluleVersion(l, 'pilotes'), `${TEXTES.versionAbsente} → v0.75.0`);
});

test('a V1b already up to date: nothing written, « à jour »', async () => {
  const f = avecPilotes(fausseCarte({ capteurs: 'V1ab', zone: '{}' }), {
    presents: { 'wsen_pads/device.mpy': SHA_PILOTE },
  });
  const p = preparer(f, { pilotes: async () => PILOTES });
  const r = await p.resultat;
  assert.equal(r.resultat, 'prete');
  assert.deepEqual(f.journal.fichiers, []);
  assert.deepEqual(p.vues.at(-1).lignes.pilotes, { etat: 'a-jour', version: 'v0.75.0' });
  assert.equal(celluleVersion(ligne(p.serie), 'pilotes'), 'v0.75.0 (inchangée)');
});

test('the drivers cannot be read (network): a failure that names them', async () => {
  const f = avecPilotes(fausseCarte({ capteurs: 'V1ab', zone: '{}' }));
  const p = preparer(f, {
    pilotes: async () => {
      throw new Error('réseau');
    },
  });
  const r = await p.resultat;
  assert.equal(r.resultat, 'echec');
  assert.equal(r.raison, TEXTES.raisonPilotes('réseau'));
  assert.equal(ligne(p.serie).etape, 'pilotes');
  assert.deepEqual(p.vues.at(-1).lignes.pilotes, { etat: 'echec', version: null });
});

test('the question fails: a failure; the board unplugged: unfinished at the drivers', async () => {
  const f = avecPilotes(fausseCarte(), { v1ab: new Error('pas de réponse') });
  const r = await preparer(f, { pilotes: async () => PILOTES }).resultat;
  assert.equal(r.resultat, 'echec');
  assert.equal(r.raison, TEXTES.raisonPilotes('pas de réponse'));

  const g = avecPilotes(fausseCarte({ capteurs: 'V1ab', zone: '{}' }), {
    debrancheeEnEcrivant: true,
  });
  const p = preparer(g, { pilotes: async () => PILOTES });
  const s = await p.resultat;
  assert.equal(s.resultat, 'inachevee');
  assert.equal(ligne(p.serie).etape, 'pilotes');
  assert.equal(p.vues.at(-1).installation, false);
});
