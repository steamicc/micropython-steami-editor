import assert from 'node:assert/strict';
import test from 'node:test';
import { creerSession } from '@steamicc/board-connection/deroulement';
import { TEXTES } from '../textes/fr.mjs';
import { BOUCLE_MATERIELLE, avecReprise, reprendre, surveillerBoucle } from './boucle.mjs';

const TOUR = 'sortie\r\nMPY: sync filesystems\r\nMPY: soft reboot\r\n';
const BANNIERE =
  'MicroPython v1.29.0 on 2026-12-01; STEAM32-WB55 with STM32WB55RGV6\r\n' +
  'Type "help()" for more information.\r\n>>> ';
const OCTET_MS = 10 / 115.2;

// Same numbers at each run.
function hasard(graine) {
  let x = graine * 7919 + 1;
  return () => {
    x = (x * 48271) % 2147483647;
    return x / 2147483647;
  };
}

// A board that restarts in a loop, on a virtual clock, after main.c, uart.c and
// pyexec.c: Ctrl-C acts during `duree` ms out of `tour`; elsewhere it fills the
// buffer of the port, that only a hardware reset empties. reset: the DAPLink can
// reset it; an old one says nothing. lente: [from, to], when the browser rounds
// the timers of the page up to a second (grain), the ones that read the port too.
function carteEnBoucle({
  duree = 1,
  tour = 400,
  graine = 1,
  reset = true,
  tours = Infinity,
  lente = [0, 0],
  grain = 1000,
} = {}) {
  const alea = hasard(graine);
  let t = 0;
  let evenements = [];
  let generation = 0;
  let tampon = 0;
  let fil = 0; // when the wire to the board is free
  let mode = 'redemarrage';
  let finDeMain = null;
  const ecouteurs = new Set();
  const journal = { ecrits: 0, resets: 0, interruptions: 0, resetsPendantMain: 0 };
  const prevoir = (quand, fn, g = generation) => {
    evenements.push({ quand, fn, g });
    evenements.sort((a, b) => a.quand - b.quand);
  };
  // When a timer of the page really ends.
  const reveil = (quand) =>
    quand < lente[0] || quand >= lente[1]
      ? quand
      : Math.min(Math.ceil(quand / grain) * grain, lente[1]);
  // The page reads the port every few ms.
  const emettre = (texte) => {
    const octets = new TextEncoder().encode(texte);
    prevoir(
      reveil(t + octets.length * OCTET_MS + 1 + alea() * 7),
      () => ecouteurs.forEach((fn) => fn(octets)),
      null,
    );
  };
  function lancer(delai) {
    prevoir(t + delai * (0.995 + alea() * 0.01), () => {
      mode = 'main';
      finDeMain = t + duree;
      prevoir(finDeMain, () => {
        mode = 'redemarrage';
        emettre(TOUR);
        journal.tours = (journal.tours ?? 0) + 1;
        if (journal.tours >= tours) return;
        lancer(tour - duree);
      });
    });
  }
  function recevoir(octet) {
    if (mode === 'invite') {
      if (octet === 3) emettre('\r\n>>> ');
      return;
    }
    if (tampon >= 259) return; // the port stopped listening
    if (octet === 3 && mode === 'main') {
      journal.interruptions += 1;
      generation += 1;
      mode = 'erreur';
      emettre('KeyboardInterrupt: \r\n');
      prevoir(t + 1500, () => {
        mode = 'invite';
        emettre(BANNIERE);
        for (; tampon; tampon--) emettre('\r\n>>> ');
      });
    } else tampon += 1;
  }
  async function attendre(ms) {
    const fin = reveil(t + ms);
    // Other promises first, as with real timers.
    for (let i = 0; i < 5; i++) await null;
    while (evenements.length && evenements[0].quand <= fin) {
      const { quand, fn, g } = evenements.shift();
      t = Math.max(t, quand);
      if (g === null || g === generation) fn();
      for (let i = 0; i < 5; i++) await null;
    }
    t = fin;
  }
  const carte = {
    etat: { connectee: true },
    ecouterSerie(fn) {
      ecouteurs.add(fn);
      return () => ecouteurs.delete(fn);
    },
    async ecrireSerie(octets) {
      journal.ecrits += octets.length;
      for (const o of octets) {
        fil = Math.max(fil, t + 2) + OCTET_MS;
        prevoir(fil, () => recevoir(o), null);
      }
    },
    async lireVersionDaplink() {
      return reset ? { numero: 5, date: 20261129 } : null;
    },
    async redemarrer() {
      journal.demandes = (journal.demandes ?? 0) + 1;
      if (!reset) return;
      journal.resets += 1;
      if (mode === 'main') journal.resetsPendantMain += 1;
      generation += 1;
      tampon = 0;
      mode = 'redemarrage';
      lancer(tour * 1.2);
    },
  };
  lancer(tour / 2);
  return {
    carte,
    journal,
    attendre,
    maintenant: () => t,
    emettre,
    get reste() {
      return evenements.filter((e) => e.g === null).length;
    },
    get mode() {
      return mode;
    },
    get tampon() {
      return tampon;
    },
  };
}

for (const duree of [0.5, 1, 5, 300]) {
  test(`taken back, main.py running for ${duree} ms at each turn`, async () => {
    for (let graine = 1; graine <= 40; graine++) {
      const b = carteEnBoucle({ duree, graine });
      assert.equal(await reprendre(b), 'libre', `board ${graine}, ${JSON.stringify(b.journal)}`);
      assert.equal(b.mode, 'invite');
      assert.equal(b.journal.interruptions, 1);
      // Nothing left on its way to the action that follows.
      assert.equal(b.reste, 0);
      assert.equal(b.tampon, 0);
      // Never reset while main.py may be writing a file.
      assert.equal(b.journal.resetsPendantMain, 0);
    }
  });
}

test('one burst never fills the port, whatever the moment', async () => {
  const b = carteEnBoucle({ duree: 0 });
  await reprendre({ ...b, limite: 1000 });
  assert.ok(b.tampon < 259);
});

test('a steady flow of Ctrl-C would make the board deaf', async () => {
  // Not the code of the editor: why it does not do that.
  let libres = 0;
  for (let graine = 1; graine <= 40; graine++) {
    const b = carteEnBoucle({ graine });
    for (let i = 0; i < 10_000 / 7; i++) {
      await b.carte.ecrireSerie(Uint8Array.of(3));
      await b.attendre(7);
    }
    if (b.mode === 'invite') libres += 1;
  }
  assert.ok(libres > 8 && libres < 32, `${libres} out of 40`);
});

test('not taken back: it stops at the limit', async () => {
  const b = carteEnBoucle({ duree: 0 });
  assert.equal(await reprendre(b), 'echec');
  assert.ok(b.maintenant() >= 30_000 && b.maintenant() < 35_000, `${b.maintenant()} ms`);
});

test('an old DAPLink cannot reset the board: one burst, then it says so', async () => {
  assert.equal(await reprendre(carteEnBoucle({ duree: 300, reset: false })), 'libre');
  const b = carteEnBoucle({ duree: 0, reset: false });
  assert.equal(await reprendre(b), 'bloquee');
  // The port is full: the next ones would be of no use.
  assert.equal(b.journal.ecrits, 248);
  assert.ok(b.maintenant() < 3000);
});

// A hidden tab, or a covered window: main.py may be writing a file when the
// text that came before it is read.
for (const duree of [1, 100, 300]) {
  test(`timers of 1 s, ${duree} ms of main.py: never a reset while it runs`, async () => {
    for (let graine = 1; graine <= 40; graine++) {
      // All along; then for a while, from any moment.
      for (const lente of [
        [0, Infinity],
        [300 + graine * 37, 4000 + graine * 91],
        [2500 + graine * 53, 9000 + graine * 17],
      ]) {
        const b = carteEnBoucle({ duree, graine, lente });
        const resultat = await reprendre(b);
        const texte = `board ${graine}, slow ${lente}: ${resultat} ${JSON.stringify(b.journal)}`;
        assert.equal(b.journal.resetsPendantMain, 0, texte);
        // Too slow is not a failure, which would lead to the install.
        assert.ok(
          ['libre', lente[1] === Infinity ? 'ralentie' : 'libre'].includes(resultat),
          texte,
        );
      }
    }
  });
}

// The first bursts are lost: a reset is wanted at the very time when the timers
// become slow, or are on time again with an old text still to read.
test('timers that change at any moment: never a reset while main.py runs', async () => {
  let resets = 0;
  for (const duree of [100, 300]) {
    for (let de = 800; de < 1700; de += 7) {
      const b = carteEnBoucle({ duree, graine: de, lente: [de, de + 1500 + ((de * 13) % 900)] });
      const { ecrireSerie } = b.carte;
      let n = 0;
      b.carte.ecrireSerie = async (octets) => (n++ < 3 ? undefined : ecrireSerie(octets));
      assert.equal(await reprendre(b), 'libre');
      resets += b.journal.resets;
      assert.equal(b.journal.resetsPendantMain, 0, `slow from ${de} ms, main.py ${duree} ms`);
    }
  }
  assert.ok(resets >= 3 * 2 * 100);
});

test('the page freezes while a burst leaves: no reset on the old text read after it', async () => {
  let resets = 0;
  for (let gel = 330; gel <= 430; gel += 5) {
    for (let graine = 1; graine <= 10; graine++) {
      const lente = [0, 0];
      const b = carteEnBoucle({ duree: 100, graine, lente, grain: 1e9 });
      const { ecrireSerie } = b.carte;
      let n = 0;
      // The first burst is lost, and the page reads nothing before the end of the freeze.
      b.carte.ecrireSerie = async (octets) => {
        if (n++) return ecrireSerie(octets);
        lente[0] = b.maintenant();
        lente[1] = lente[0] + gel;
        return b.attendre(gel);
      };
      assert.equal(await reprendre(b), 'libre');
      resets += b.journal.resets;
      assert.equal(b.journal.resetsPendantMain, 0, `board ${graine}, frozen for ${gel} ms`);
    }
  }
  assert.ok(resets >= 210);
});

test('late at each turn, so without any burst: slowed down, not a failure', async () => {
  const b = carteEnBoucle();
  let recu = false;
  b.carte.ecouterSerie(() => {
    recu = true;
  });
  const attendre = async (ms) => {
    await b.attendre(ms);
    if (!recu) return;
    recu = false;
    await b.attendre(40); // a long task after each read
  };
  assert.equal(await reprendre({ ...b, attendre }), 'ralentie');
  assert.equal(b.journal.ecrits, 0);
});

test('hidden: nothing leaves, the time does not count, then it goes on', async () => {
  const b = carteEnBoucle({ duree: 100, lente: [1000, 300_000] });
  const cachee = () => b.maintenant() >= 1000 && b.maintenant() < 300_000;
  const pauses = [];
  let envoisCaches = 0;
  for (const nom of ['ecrireSerie', 'redemarrer']) {
    const vrai = b.carte[nom];
    b.carte[nom] = (...args) => {
      if (cachee()) envoisCaches += 1;
      return vrai(...args);
    };
  }
  b.journal.interruptions = 0;
  const options = { ...b, cachee, surPause: (oui) => pauses.push([oui, b.maintenant()]) };
  // Not taken back by the first burst.
  const { ecrireSerie } = b.carte;
  let n = 0;
  b.carte.ecrireSerie = async (octets) => (n++ ? ecrireSerie(octets) : undefined);
  assert.equal(await reprendre(options), 'libre');
  assert.equal(envoisCaches, 0);
  assert.equal(b.journal.resetsPendantMain, 0);
  assert.deepEqual(
    pauses.map(([oui]) => oui),
    [true, false],
  );
  assert.ok(pauses[1][1] >= 300_000 && b.maintenant() < 310_000);
});

test('hidden, then never taken back: the whole time is given once it is seen', async () => {
  const b = carteEnBoucle({ duree: 0, lente: [5000, 60_000] });
  const cachee = () => b.maintenant() >= 5000 && b.maintenant() < 60_000;
  assert.equal(await reprendre({ ...b, cachee }), 'echec');
  assert.ok(b.maintenant() >= 84_000 && b.maintenant() < 91_000, `${b.maintenant()} ms`);
});

test('cancelled while hidden', async () => {
  const b = carteEnBoucle({ duree: 0 });
  const fin = reprendre({ ...b, cachee: () => true, continuer: () => b.maintenant() < 2000 });
  assert.equal(await fin, 'annulee');
  assert.equal(b.journal.ecrits, 0);
});

test('cancelled: nothing more leaves', async () => {
  const b = carteEnBoucle({ duree: 0 });
  let continuer = true;
  const fin = reprendre({ ...b, continuer: () => continuer });
  // The clock only moves with the code under test: cancelled after two bursts.
  const { ecrireSerie } = b.carte;
  b.carte.ecrireSerie = async (octets) => {
    await ecrireSerie(octets);
    if (b.journal.ecrits > 300) continuer = false;
  };
  assert.equal(await fin, 'annulee');
  assert.equal(b.journal.ecrits, 2 * 248);
});

test('the board leaves meanwhile', async () => {
  const b = carteEnBoucle();
  b.carte.ecrireSerie = async () => {
    b.carte.etat = { connectee: false };
    throw new Error('gone');
  };
  assert.equal(await reprendre(b), 'perdue');
});

test('a board that does not restart any more gets nothing', async () => {
  const b = carteEnBoucle({ tours: 1 });
  assert.equal(await reprendre(b), 'calme');
  assert.deepEqual([b.journal.ecrits, b.journal.resets], [0, 0]);
});

// What the board sends: [[time, text], …]. Gives session.etat after each one.
function surveiller(recus, etat = {}) {
  let t = 0;
  let recevoir;
  const session = creerSession({ planifier: (fn) => fn() });
  session.retenir(etat);
  const carte = {
    ecouterSerie(fn) {
      recevoir = fn;
    },
  };
  const surveillance = surveillerBoucle({
    carte,
    session,
    maintenant: () => t,
    attendre: async (ms) => {
      t += ms;
    },
  });
  const etats = recus.map(([quand, texte]) => {
    t = quand;
    recevoir(new TextEncoder().encode(texte));
    return Boolean(session.etat.boucle);
  });
  return { etats, session, surveillance };
}

const REDEMARRAGE = 'MPY: sync filesystems\r\nMPY: soft reboot\r\n';

test('three restarts in a short time are a loop, also cut anywhere', () => {
  const { etats, session } = surveiller([
    [0, REDEMARRAGE],
    [400, `a\r\n${REDEMARRAGE.slice(0, 30)}`],
    [405, REDEMARRAGE.slice(30)],
    [800, REDEMARRAGE],
  ]);
  assert.deepEqual(etats, [false, false, false, true]);
  assert.equal(session.etat.programmeLance, true);
});

test('not a loop: one restart, slow ones, or with a prompt between them', () => {
  const jamais = (recus, etat) =>
    assert.ok(!surveiller(recus, etat).etats.includes(true), JSON.stringify(recus));
  jamais([[0, REDEMARRAGE]]);
  jamais([0, 3000, 6000, 9000].map((t) => [t, REDEMARRAGE]));
  jamais([0, 400, 800, 1200].map((t) => [t, `${REDEMARRAGE}${BANNIERE}`]));
  // A program that prints this text.
  jamais([
    [0, REDEMARRAGE],
    [10, 'MPY: soft reboot\r\nMPY: soft reboot\r\nMPY: soft reboot\r\n'],
  ]);
  // Essayer runs in the raw REPL.
  jamais(
    [0, 10, 20, 30].map((t) => [t, REDEMARRAGE]),
    { etape: 'programme', tache: null },
  );
});

test('a prompt ends the loop', () => {
  const { session } = surveiller([
    [0, REDEMARRAGE.repeat(3)],
    [2000, BANNIERE],
  ]);
  assert.equal(session.etat.boucle, false);
});

test('a silent board is not taken for a loop', async () => {
  const { surveillance } = surveiller([]);
  assert.equal(await surveillance.confirmer(), false);
  // One restart, then nothing: it waits a little, and says no.
  assert.equal(await surveiller([[0, REDEMARRAGE]]).surveillance.confirmer(), false);
});

// avecReprise() over a REPL that answers once the board is taken back. resultats:
// what each attempt gives.
function reprises(resultats, { boucle = true } = {}) {
  const session = creerSession({ planifier: (fn) => fn() });
  session.retenir({ boucle });
  let libre = false;
  const appels = [];
  const action = (nom) => async () => {
    appels.push(nom);
    return libre;
  };
  const repl = avecReprise(
    { interrompre: action('interrompre'), arreter: action('arreter') },
    {
      session,
      carte: {},
      surveillance: { confirmer: async () => Boolean(session.etat.boucle) },
      reprendre: async ({ continuer }) => {
        appels.push('reprendre');
        assert.equal(session.etat.reprise.etat, 'encours');
        const resultat = resultats.shift();
        if (resultat === 'annulee') {
          session.retenir({ reprise: { ...session.etat.reprise, etat: 'annulee' } });
          assert.equal(continuer(), false);
        }
        libre = resultat === 'libre';
        return resultat;
      },
    },
  );
  return { appels, repl, session };
}

test('a board in a loop is taken back first, then the action goes on', async () => {
  const { appels, repl, session } = reprises(['libre']);
  assert.equal(await repl.interrompre(), true);
  assert.deepEqual(appels, ['reprendre', 'interrompre']);
  const { boucle, reprise, programmeLance } = session.etat;
  // What main.py left must not stay for the next program.
  assert.deepEqual([boucle, reprise, programmeLance], [false, null, true]);
});

test('no flow of Ctrl-C for a board that is not in a loop, even without an answer', async () => {
  const { appels, repl } = reprises([], { boucle: false });
  assert.equal(await repl.interrompre(), false);
  assert.equal(await repl.arreter(), false);
  assert.deepEqual(appels, ['interrompre', 'arreter']);
});

test('a first failure is an error; after the second one, the install can be offered', async () => {
  const { appels, repl, session } = reprises(['echec', 'echec']);
  session.commencer('a');
  await assert.rejects(repl.interrompre(), { message: TEXTES.repriseEchec });
  session.commencer('a');
  assert.equal(await repl.interrompre(), false);
  // The same action asks again: no other attempt of 30 s.
  assert.equal(await repl.interrompre(), false);
  assert.equal(appels.filter((a) => a === 'reprendre').length, 2);
});

test('Arrêter never advises Reset for a loop; a cancelled attempt says so', async () => {
  const { repl } = reprises(['echec', 'echec', 'annulee']);
  for (let i = 0; i < 2; i++)
    await assert.rejects(repl.arreter(), { message: TEXTES.repriseEchec });
  const annulee = reprises(['annulee']);
  await assert.rejects(annulee.repl.arreter(), { message: TEXTES.repriseAnnulee });
  assert.equal(annulee.session.etat.reprise, null);
  assert.equal(annulee.session.etat.boucle, true);
});

test('the end of a cancelled attempt does not cancel the next one', async () => {
  const session = creerSession({ planifier: (fn) => fn() });
  session.retenir({ boucle: true });
  const essais = [];
  const repl = avecReprise(
    { interrompre: async () => true, arreter: async () => true },
    {
      session,
      carte: {},
      surveillance: { confirmer: async () => true },
      reprendre: ({ continuer }) => new Promise((resoudre) => essais.push({ continuer, resoudre })),
    },
  );
  session.commencer('a');
  const un = repl.interrompre();
  session.retenir({ reprise: { ...session.etat.reprise, etat: 'annulee' } });
  session.commencer('a');
  const deux = repl.interrompre();
  assert.deepEqual(
    essais.map((a) => a.continuer()),
    [false, true],
  );
  essais[0].resoudre('annulee');
  await assert.rejects(un, { message: TEXTES.repriseAnnulee });
  assert.equal(session.etat.reprise.etat, 'encours');
  assert.equal(essais[1].continuer(), true);
  essais[1].resoudre('libre');
  assert.equal(await deux, true);
  assert.equal(session.etat.reprise, null);
});

test('the console: each line typed again is another attempt', async () => {
  const { appels, repl, session } = reprises(['echec', 'echec', 'echec']);
  session.retenir({ saisie: 'ouverture' }); // and the same run
  for (let i = 0; i < 3; i++) {
    await assert.rejects(repl.interrompre(), { message: TEXTES.repriseEchec });
  }
  assert.equal(appels.filter((a) => a === 'reprendre').length, 3);
});

test('a slow page or an old DAPLink: said, and never leads to the install', async () => {
  const { repl, session } = reprises(['ralentie', 'bloquee', 'echec']);
  await assert.rejects(repl.interrompre(), { message: TEXTES.repriseRalentie });
  // The page may be in sight already: another advice then.
  assert.match(TEXTES.repriseRalentie, /fenêtre visible.*autres onglets.*recharger la page/i);
  await assert.rejects(repl.interrompre(), { message: TEXTES.repriseDaplink });
  assert.ok(!session.etat.repriseRatee);
  await assert.rejects(repl.interrompre(), { message: TEXTES.repriseEchec });
});

test('the console tries again after two failures of Essayer and no install', async () => {
  const { appels, repl, session } = reprises(['echec', 'echec', 'echec', 'libre']);
  session.commencer('a');
  await assert.rejects(repl.interrompre(), { message: TEXTES.repriseEchec });
  session.commencer('a');
  assert.equal(await repl.interrompre(), false);
  session.retenir({ etape: 'fini', saisie: 'ouverture' }); // the same run
  await assert.rejects(repl.interrompre(), { message: TEXTES.repriseEchec });
  assert.equal(await repl.interrompre(), true);
  assert.equal(appels.filter((a) => a === 'reprendre').length, 4);
});

// A board whose main.py resets the core, on a virtual clock: nothing is printed,
// Ctrl-C acts during `fenetre` ms of each turn of `tour` ms, when main.py runs;
// the port only keeps what came during the last `ecoute` ms before it (as seen on
// a V1c), and stops listening once full.
function carteEnBoucleMaterielle({ tour = 2300, fenetre = 3, ecoute = 300 } = {}) {
  let t = 0;
  let libre = false;
  const ecouteurs = new Set();
  const envois = [];
  let lectures = 0;
  const debutMain = (quand) => Math.floor(quand / tour) * tour + tour - 10;
  const carte = {
    etat: { connectee: true },
    ecouterSerie(fn) {
      ecouteurs.add(fn);
      return () => ecouteurs.delete(fn);
    },
    async ecrireSerie(octets) {
      envois.push(t);
      if (libre) {
        for (const fn of ecouteurs) fn(new TextEncoder().encode('\r\n>>> '));
        return;
      }
      for (const o of octets) {
        const main = debutMain(t);
        const avant = envois.filter(
          (q) => q >= main - ecoute && q < main && q > main - tour,
        ).length;
        if (o === 3 && t >= main && t < main + fenetre && avant < 259) {
          libre = true;
          for (const fn of ecouteurs) {
            fn(new TextEncoder().encode(`KeyboardInterrupt: \r\n${BANNIERE}`));
          }
        }
      }
    },
    async lireResetCoeur() {
      lectures += 1;
      return !libre;
    },
  };
  return {
    carte,
    envois,
    get lectures() {
      return lectures;
    },
    maintenant: () => t,
    attendre: async (ms) => {
      for (let i = 0; i < 5; i++) await null;
      t += ms;
    },
  };
}

test('hardware resets in a loop: Ctrl-C a few ms apart take the board back', async () => {
  const b = carteEnBoucleMaterielle();
  assert.equal(await reprendre({ ...b, materiel: true, cachee: () => false }), 'libre');
  // One Ctrl-C at a time, never closer than 2 ms (1 ms never worked on a V1c).
  const ecarts = b.envois.slice(1).map((q, i) => q - b.envois[i]);
  assert.ok(Math.min(...ecarts) >= 2, String(Math.min(...ecarts)));
  assert.ok(b.maintenant() < 10_000, String(b.maintenant()));
});

test('hardware resets in a loop, never reached: it stops at the limit', async () => {
  const b = carteEnBoucleMaterielle({ fenetre: 0 });
  assert.equal(
    await reprendre({ ...b, materiel: true, cachee: () => false, limite: 5000 }),
    'echec',
  );
});

test('hardware resets in a loop: hidden, nothing leaves; cancelled, nothing more', async () => {
  const b = carteEnBoucleMaterielle({ fenetre: 0 });
  let cachee = true;
  let suite = true;
  const pauses = [];
  const resultat = reprendre({
    ...b,
    materiel: true,
    cachee: () => cachee,
    continuer: () => suite,
    surPause: (oui) => pauses.push(oui),
  });
  for (let i = 0; i < 50; i++) await null;
  assert.equal(b.envois.length, 0);
  cachee = false;
  for (let i = 0; i < 200; i++) await null;
  assert.ok(b.envois.length > 0);
  suite = false;
  assert.equal(await resultat, 'annulee');
  const envoyes = b.envois.length;
  await b.attendre(100);
  assert.equal(b.envois.length, envoyes);
  assert.deepEqual(pauses, [true, false]);
});

test('a silent board whose core resets again and again is a loop of resets', async () => {
  const b = carteEnBoucleMaterielle();
  const session = creerSession({ planifier: (fn) => fn() });
  const surveillance = surveillerBoucle({ carte: b.carte, session, attendre: b.attendre });
  assert.equal(await surveillance.confirmer(), true);
  assert.equal(session.etat.boucle, BOUCLE_MATERIELLE);
  assert.equal(session.etat.programmeLance, true);
});

test('a silent board without a recent reset: no wait, not a loop', async () => {
  const session = creerSession({ planifier: (fn) => fn() });
  let attente = 0;
  const carte = {
    etat: { connectee: true },
    ecouterSerie: () => () => {},
    lireResetCoeur: async () => false,
  };
  const surveillance = surveillerBoucle({
    carte,
    session,
    attendre: async (ms) => {
      attente += ms;
    },
  });
  assert.equal(await surveillance.confirmer(), false);
  assert.equal(attente, 0);
  // One old reset only: read again one turn later, not a loop.
  const lectures = [true, false];
  carte.lireResetCoeur = async () => lectures.shift();
  assert.equal(await surveillance.confirmer(), false);
  assert.equal(session.etat.boucle ?? false, false);
});

test('a reset before this REPL (its connection) raises the flag: forgotten without a wait (#285)', async () => {
  const session = creerSession({ planifier: (fn) => fn() });
  let attente = 0;
  // The connection reset the core: the flag is raised once, then no more.
  const lectures = [true];
  const carte = {
    etat: { connectee: true },
    ecouterSerie: () => () => {},
    lireResetCoeur: async () => lectures.shift() ?? false,
  };
  const surveillance = surveillerBoucle({
    carte,
    session,
    attendre: async (ms) => {
      attente += ms;
    },
  });
  const repl = avecReprise(
    { interrompre: async () => false, arreter: async () => false },
    { session, carte, surveillance },
  );
  assert.equal(await repl.interrompre(), false);
  assert.equal(attente, 0);
  assert.deepEqual(lectures, []);
  assert.equal(await repl.interrompre(), false);
  assert.equal(attente, 0);
  assert.equal(session.etat.boucle ?? false, false);
});

test('a loop of resets after the connection: found at the next failure', async () => {
  const session = creerSession({ planifier: (fn) => fn() });
  const carte = {
    etat: { connectee: true },
    ecouterSerie: () => () => {},
    // Raised at each read: the core keeps restarting.
    lireResetCoeur: async () => true,
  };
  const surveillance = surveillerBoucle({ carte, session, attendre: async () => {} });
  let repris = 0;
  const repl = avecReprise(
    { interrompre: async () => repris > 0, arreter: async () => true },
    {
      session,
      carte,
      surveillance,
      reprendre: async ({ materiel }) => {
        assert.equal(materiel, true);
        repris += 1;
        return 'libre';
      },
    },
  );
  // The first failure only forgets the reset of the connection.
  assert.equal(await repl.interrompre(), false);
  assert.equal(repris, 0);
  assert.equal(await repl.interrompre(), true);
  assert.equal(repris, 1);
});

test('a loop of resets is taken back the hardware way', async () => {
  let materiel = null;
  const session = creerSession({ planifier: (fn) => fn() });
  session.retenir({ boucle: BOUCLE_MATERIELLE });
  const repl = avecReprise(
    { interrompre: async () => true, arreter: async () => true },
    {
      session: session,
      carte: {},
      surveillance: { confirmer: async () => true },
      reprendre: async (options) => {
        materiel = options.materiel;
        return 'libre';
      },
    },
  );
  assert.equal(await repl.interrompre(), true);
  assert.equal(materiel, true);
  assert.equal(session.etat.boucle, false);
});
