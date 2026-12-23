import assert from 'node:assert/strict';
import test from 'node:test';
import { creerSaisie } from './saisie.mjs';
import { arreterEssai, signalerPerte } from './essai.mjs';
import { etatBoutons } from './situation.mjs';
import { BANNIERE, jusqua, preparerCarte } from './fauxFlash.mjs';
import { TEXTES } from '../textes/fr.mjs';

function preparer(options) {
  const p = preparerCarte(options);
  const saisie = creerSaisie({
    ...p.dependances,
    journal: p.journal,
    attendre: async () => {},
  });
  return { ...p, saisie };
}

test('the first line opens the prompt, then its answer is shown', async () => {
  const { ecrits, emettre, journal, repl, saisie, session } = preparer();
  assert.equal(await saisie.envoyerLigne('1+1'), true);
  assert.deepEqual(repl.journal, ['interrompre']);
  assert.equal(ecrits.join(''), '1+1\r');
  assert.equal(session.etat.saisie, 'commande');
  emettre('1+1\r\n2\r\n>>> ');
  assert.equal(journal.texte, '>>> 1+1\n2\n>>> ');
  assert.equal(session.etat.saisie, 'prete');
  // The prompt is already there for the next one.
  await saisie.envoyerLigne('2+2');
  assert.deepEqual(repl.journal, ['interrompre']);
  assert.equal(ecrits.join(''), '1+1\r2+2\r');
});

test('a block in progress ends at its prompt, indented or not', async () => {
  const { emettre, saisie, session } = preparer();
  await saisie.envoyerLigne('for i in range(3):');
  emettre('for i in range(3):\r\n...     ');
  assert.equal(session.etat.saisie, 'bloc');
});

// The paste mode of pyexec_friendly_repl: every byte is echoed, and nothing
// runs before Ctrl-D. perdre(n): the nth byte is lost on the way.
function modeCollage(
  { carte, ecrits, emettre },
  { perdre = -1, sourde = false, reponse = 'réponse\r\n' } = {},
) {
  let colle = null;
  let n = 0;
  const executes = [];
  carte.ecrireSerie = async (octets) => {
    ecrits.push(String.fromCharCode(...octets));
    for (const o of octets) {
      if (colle === null) {
        if (o === 5 && !sourde) {
          colle = [];
          emettre('\r\npaste mode; Ctrl-C to cancel, Ctrl-D to finish\r\n=== ');
        }
      } else if (o === 4 || o === 3) {
        if (o === 4) executes.push(new TextDecoder().decode(Uint8Array.from(colle)));
        colle = null;
        emettre(o === 4 ? `\r\n${reponse}>>> ` : '\r\n>>> ');
      } else if (n++ !== perdre) {
        colle.push(o);
        emettre(o === 13 ? '\r\n=== ' : Uint8Array.of(o));
      }
    }
  };
  return executes;
}

test('accents go by the paste mode, which does not show', async () => {
  const p = preparer();
  const executes = modeCollage(p);
  assert.equal(await p.saisie.envoyerLigne('print("température °")'), true);
  assert.deepEqual(executes, ['print("température °")']);
  assert.equal(p.journal.texte, '>>> print("température °")\nréponse\n>>> ');
  assert.equal(p.session.etat.saisie, 'prete');
});

test('several lines go together, and show as they were typed', async () => {
  const p = preparer();
  const executes = modeCollage(p);
  assert.equal(await p.saisie.envoyerLigne('for i in range(2):\n\tprint(i)\n\n'), true);
  assert.deepEqual(executes, ['for i in range(2):\r\tprint(i)']);
  assert.equal(p.journal.texte, '>>> for i in range(2):\n... \tprint(i)\nréponse\n>>> ');
});

test('a single line pasted with its line end is a line like another', async () => {
  const { ecrits, saisie } = preparer();
  await saisie.envoyerLigne('1+1\r\n');
  assert.equal(ecrits.join(''), '1+1\r');
});

test('a byte lost on the way: nothing runs, and it is said', async () => {
  const p = preparer();
  const executes = modeCollage(p, { perdre: 3 });
  assert.equal(await p.saisie.envoyerLigne('x = "é"'), false);
  assert.deepEqual(executes, []);
  assert.equal(p.ecrits.at(-1), '\x03');
  assert.equal(p.session.etat.erreur, TEXTES.saisieCollageEchec);
  assert.equal(p.session.etat.saisie, null);
  assert.equal(p.ecouteurs.size, 0);
});

test('no paste mode (the prompt was the one of a program): nothing is typed', async () => {
  const p = preparer();
  modeCollage(p, { sourde: true });
  assert.equal(await p.saisie.envoyerLigne('é'), false);
  assert.deepEqual(p.ecrits, ['\x05', '\x03']);
  assert.equal(p.session.etat.erreur, TEXTES.saisieCollageEchec);
});

test('accents and several lines: refused in a block and for input()', async () => {
  const { ecrits, emettre, saisie, session } = preparer();
  await saisie.envoyerLigne('for i in range(2):');
  // The board runs something, or waits for an answer.
  for (const texte of ['Zoé', 'a\nb']) {
    session.retenir({ erreur: null });
    assert.equal(await saisie.envoyerLigne(texte), false);
    assert.equal(session.etat.erreur, TEXTES.saisieRefusReponse);
  }
  emettre('for i in range(2):\r\n...     ');
  for (const texte of ['print("é")', 'a\nb']) {
    session.retenir({ erreur: null });
    assert.equal(await saisie.envoyerLigne(texte), false);
    assert.equal(session.etat.erreur, TEXTES.saisieRefusBloc);
  }
  assert.equal(ecrits.join(''), 'for i in range(2):\r');
  assert.equal(session.etat.saisie, 'bloc');
});

test('a block cannot start with an accent on its first line alone', async () => {
  const { ecrits, saisie, session } = preparer();
  assert.equal(await saisie.envoyerLigne('for c in "été":  # é'), false);
  assert.equal(session.etat.erreur, TEXTES.saisieRefusDebut);
  assert.deepEqual(ecrits, []);
});

test('a ":" at the end of a comment or of a text does not start a block', async () => {
  for (const texte of [
    'x = 1  # durée :',
    'print("durée :")  # é :',
    'for c in "été": print(c)  # à voir :',
    'for c in "é#:": print(c)',
  ]) {
    const p = preparer();
    const executes = modeCollage(p);
    assert.equal(await p.saisie.envoyerLigne(texte), true, texte);
    assert.deepEqual(executes, [texte]);
  }
  for (const texte of ['if x == "é#":', "while 'é':  # : et", 'async def f(a="é") :']) {
    const p = preparer();
    assert.equal(await p.saisie.envoyerLigne(texte), false, texte);
    assert.equal(p.session.etat.erreur, TEXTES.saisieRefusDebut);
  }
});

test('the control characters of a paste do not reach the board', async () => {
  const { ecrits, saisie } = preparer();
  await saisie.envoyerLigne('a\x01\x04\x1b\x7f\x00b');
  assert.equal(ecrits.join(''), 'ab\r');
});

test('the spaces typed over the automatic ones: no odd character, even cut', async () => {
  const { emettre, journal, saisie, session } = preparer();
  await saisie.envoyerLigne('for i in range(2):');
  emettre('for i in range(2):\r\n...     ');
  await saisie.envoyerLigne('    x');
  emettre('\b\b\b\x1b');
  emettre('[K   x\r\n... ');
  assert.equal(journal.texte, '>>> for i in range(2):\n...     x\n... ');
  emettre('abcdefgh\x1b[6Dz');
  assert.equal(journal.texte, '>>> for i in range(2):\n...     x\n... abz');
  assert.equal(session.etat.saisie, 'commande');
});

test('a long line goes by small pieces', async () => {
  const { carte, ecrits, saisie } = preparer();
  const tailles = [];
  const { ecrireSerie } = carte;
  carte.ecrireSerie = (o) => {
    tailles.push(o.length);
    return ecrireSerie(o);
  };
  await saisie.envoyerLigne('x'.repeat(100));
  assert.ok(Math.max(...tailles) <= 32);
  assert.equal(ecrits.join(''), `${'x'.repeat(100)}\r`);
});

test('the error of the last program goes above what is typed', async () => {
  const { journal, saisie, session } = preparer();
  journal.ajouter('sortie');
  session.retenir({ traceback: 'Traceback\r\n' });
  await saisie.envoyerLigne('x');
  assert.equal(journal.texte, 'sortie\nTraceback\n>>> ');
  assert.equal(session.etat.traceback, null);
});

test('Ctrl-C interrupts the line that runs', async () => {
  const { ecrits, emettre, saisie, session } = preparer();
  await saisie.envoyerLigne('while True: pass');
  await saisie.interrompre();
  assert.equal(ecrits.at(-1), '\x03');
  emettre('\r\nKeyboardInterrupt: \r\n>>> ');
  assert.equal(session.etat.saisie, 'prete');
});

test('Ctrl-D restarts the board and follows its main.py; Arrêter stops it', async () => {
  const { ecouteurs, journal, repl, saisie, session } = preparer({ sortie: 'tour\r\n' });
  const fin = saisie.redemarrer();
  await jusqua(() => repl.journal.includes('redemarrer'));
  assert.equal(session.etat.etape, 'programme');
  assert.equal(journal.texte, 'tour\n');
  assert.equal(await saisie.envoyerLigne('x'), false);
  assert.equal(await arreterEssai(session, { delai: 0 }), true);
  await fin;
  assert.equal(session.etat.message, 'Programme arrêté.');
  assert.equal(ecouteurs.size, 0);
});

test('Ctrl-D, and main.py ends by itself', async () => {
  const { saisie, session } = preparer({ sortie: BANNIERE });
  await saisie.redemarrer();
  assert.equal(session.etat.etape, 'fini');
  assert.equal(session.etat.message, 'Programme terminé.');
});

test('no answer: said, and the line is not taken', async () => {
  const { ecrits, saisie, session } = preparer({ muette: true });
  assert.equal(await saisie.envoyerLigne('1+1'), false);
  assert.deepEqual(ecrits, []);
  assert.equal(session.etat.erreur, TEXTES.carteSansReponse);
  assert.equal(session.etat.saisie, null);
});

test('nothing is sent without a board, or during a program', async () => {
  const { carte, ecrits, repl, saisie, session } = preparer({ connectee: false });
  assert.equal(await saisie.envoyerLigne('x'), false);
  carte.etat = { ...carte.etat, connectee: true };
  session.retenir({ etape: 'programme' });
  assert.equal(await saisie.envoyerLigne('x'), false);
  await saisie.interrompre();
  assert.deepEqual([...ecrits, ...repl.journal], []);
});

test('Ctrl-D while a program runs stops it, then restarts the board', async () => {
  const { repl, saisie, session } = preparer({ sortie: 'tour\r\n' });
  const premier = saisie.redemarrer();
  await jusqua(() => repl.journal.includes('redemarrer'));
  const second = saisie.redemarrer();
  await jusqua(() => repl.journal.filter((e) => e === 'redemarrer').length === 2);
  await premier;
  assert.equal(session.etat.etape, 'programme');
  assert.equal(session.etat.message, TEXTES.carteRedemarre);
  assert.equal(await arreterEssai(session, { delai: 0 }), true);
  await second;
  assert.equal(session.etat.message, 'Programme arrêté.');
});

test('another action ends the typing: its exchanges never reach the console', async () => {
  const { ecouteurs, emettre, journal, saisie, session } = preparer();
  await saisie.envoyerLigne('x');
  const avant = journal.texte;
  session.commencer('editeur', { vider: false });
  emettre('raw REPL; CTRL-B to exit\r\n>');
  assert.equal(journal.texte, avant);
  assert.equal(ecouteurs.size, 0);
  assert.equal(session.etat.saisie, null);
});

test('a line that runs keeps the files away, not Essayer', async () => {
  const { carte, saisie, session } = preparer();
  await saisie.envoyerLigne('while True: pass');
  const b = etatBoutons({ webusb: true, etatCarte: carte.etat, etatSession: session.etat });
  assert.equal(b.fichiers, false);
  assert.equal(b.essayer, true);
  assert.equal(b.saisie, true);
});

test('the board leaves: the typing is over', async () => {
  const { carte, ecouteurs, emettre, saisie, session } = preparer();
  await saisie.envoyerLigne('x');
  carte.etat = { ...carte.etat, connectee: false };
  signalerPerte(session);
  assert.equal(session.etat.saisie, null);
  emettre('reste');
  assert.equal(ecouteurs.size, 0);
});

test('the board leaves while a command runs: the console says it was cut', async () => {
  const { carte, emettre, journal, saisie, session } = preparer();
  await saisie.envoyerLigne('time.sleep(5)');
  emettre('time.sleep(5)\r\n');
  carte.etat = { ...carte.etat, connectee: false };
  signalerPerte(session);
  assert.ok(journal.texte.endsWith(`${TEXTES.saisieInterrompue}\n`), journal.texte);
});

test('the board leaves at the prompt: nothing was cut, nothing is added', async () => {
  const { carte, emettre, journal, saisie, session } = preparer();
  await saisie.envoyerLigne('1+1');
  emettre('1+1\r\n2\r\n>>> ');
  const avant = journal.texte;
  carte.etat = { ...carte.etat, connectee: false };
  signalerPerte(session);
  assert.equal(journal.texte, avant);
});

test('lines sent while the first one looks for the prompt go after it, in order', async () => {
  const { ecrits, repl, saisie } = preparer();
  const fins = await Promise.all(['a', 'b', 'c'].map((t) => saisie.envoyerLigne(t)));
  assert.deepEqual(fins, [true, true, true]);
  assert.equal(ecrits.join(''), 'a\rb\rc\r');
  assert.deepEqual(repl.journal, ['interrompre']);
});

// What readline() keeps of the bytes sent: the erasures come before its own
// indentation is overwritten.
const ligneEnvoyee = (ecrits) =>
  ecrits
    .splice(0)
    .join('')
    .replace(/^\x7f+/, '');

test('a block: the indentation is proposed, and the board gets what the field shows', async () => {
  const { ecrits, emettre, saisie, session } = preparer();
  await saisie.envoyerLigne('for i in range(3):');
  emettre('for i in range(3):\r\n...     ');
  ecrits.length = 0;
  for (const [attendue, ligne] of [
    ['    ', '    if i:  # x'],
    ['        ', '        print(i)'],
    ['        ', '    else:'],
    ['        ', "        print('a:')"],
    ['        ', '    x = 2'],
    ['    ', '  '],
  ]) {
    assert.equal(session.etat.saisie, 'bloc');
    const { proposition } = session.etat;
    assert.equal(proposition.texte, attendue, ligne);
    assert.equal(await saisie.envoyerLigne(ligne, proposition), true);
    // Erased first: MicroPython added its own, and would add to it.
    assert.match(ecrits.join(''), /^\x7f{4,}/);
    // Nothing but spaces ends the block.
    assert.equal(ligneEnvoyee(ecrits), ligne.trim() ? `${ligne}\r` : '\r');
    emettre(`${ligne}\r\n${ligne.trim() ? '...     ' : '>>> '}`);
  }
  assert.equal(session.etat.saisie, 'prete');
});

test('a line typed before the indentation showed gets it, as at the prompt of the board', async () => {
  const { ecrits, emettre, saisie } = preparer();
  await saisie.envoyerLigne('while x:');
  emettre('while x:\r\n...     ');
  ecrits.length = 0;
  await saisie.envoyerLigne('x -= 1');
  assert.equal(ligneEnvoyee(ecrits), '    x -= 1\r');
  emettre('    x -= 1\r\n...     ');
  await saisie.envoyerLigne('      y = 1');
  assert.equal(ligneEnvoyee(ecrits), '      y = 1\r');
});

test('sent at once after the first line, a line waits for the prompt of the block', async () => {
  const p = preparer();
  const saisie = creerSaisie({
    ...p.dependances,
    journal: p.journal,
    attendre: (ms) => new Promise((r) => setTimeout(r, ms)),
  });
  const premiere = saisie.envoyerLigne('for i in x:');
  const seconde = saisie.envoyerLigne('print(i)');
  await premiere;
  p.ecrits.length = 0;
  setTimeout(() => p.emettre('for i in x:\r\n...     '), 40);
  await seconde;
  assert.equal(ligneEnvoyee(p.ecrits), '    print(i)\r');
});

const ERREUR =
  "Traceback (most recent call last):\r\n  File \"<stdin>\", line 1, in <module>\r\nNameError: name 'x' isn't defined\r\n";

test('the error of a line: kept once whole, until the next line', async () => {
  const { emettre, journal, saisie, session } = preparer();
  await saisie.envoyerLigne('x');
  const reponse = `x\r\n${ERREUR}>>> `;
  for (const c of reponse.slice(0, -1)) {
    emettre(c);
    assert.equal(session.etat.traceConsole ?? null, null);
  }
  emettre(' ');
  assert.equal(session.etat.traceConsole, ERREUR);
  assert.equal(journal.texte, `>>> ${reponse.replaceAll('\r', '')}`);
  await saisie.envoyerLigne('1+1');
  assert.equal(session.etat.traceConsole, null);
  emettre('1+1\r\n2\r\n>>> ');
  assert.equal(session.etat.traceConsole, null);
});

test('a trace longer than a screen is kept whole, one printed before the end is not', async () => {
  const { emettre, saisie, session } = preparer();
  await saisie.envoyerLigne('f()');
  const cadres = '  File "<stdin>", line 1, in f\r\n'.repeat(40);
  const longue = `Traceback (most recent call last):\r\n${cadres}RuntimeError: x\r\n`;
  emettre(`f()\r\n${longue}>>> `);
  assert.equal(session.etat.traceConsole, longue);
  await saisie.envoyerLigne('g()');
  emettre(`g()\r\n${ERREUR}suite\r\n>>> `);
  assert.equal(session.etat.traceConsole, null);
});

test('the error of a pasted text is kept too', async () => {
  const p = preparer();
  modeCollage(p, { reponse: ERREUR });
  await p.saisie.envoyerLigne('print("é")\nx');
  assert.equal(p.session.etat.traceConsole, ERREUR);
});

test('the error of a line goes with the next start of a program', async () => {
  const { emettre, saisie, session } = preparer();
  await saisie.envoyerLigne('x');
  emettre(`x\r\n${ERREUR}>>> `);
  const fin = saisie.redemarrer();
  await jusqua(() => session.etat.tache?.type === 'redemarrage');
  assert.equal(session.etat.traceConsole, null);
  emettre(BANNIERE);
  await fin;
  // Another action, whose console is its own, or not.
  session.retenir({ traceConsole: ERREUR });
  session.commencer('editeur', { vider: false });
  assert.equal(session.etat.traceConsole, ERREUR);
  session.commencer('editeur');
  assert.equal(session.etat.traceConsole, null);
});

for (const [nom, serie, garde] of [
  ['the same board', 'A1', true],
  ['another board', 'B2', false],
  ['a board without a serial number', null, false],
]) {
  test(`${nom}, plugged in again: the project run before is ${garde ? 'kept' : 'forgotten'}`, async () => {
    const lancement = { projet: 'p1', fichiers: ['main.py'], enMemoire: false, carte: 'A1' };
    const console = preparer();
    console.session.retenir({ lancement, traceback: ERREUR });
    console.carte.numeroSerie = serie;
    // The error still shown is the one of the first board.
    assert.equal(console.session.etat.lancement, lancement);
    await console.saisie.envoyerLigne('import main');
    assert.equal(console.session.etat.lancement, garde ? lancement : null);

    const { carte, emettre, saisie, session } = preparer();
    session.retenir({ lancement });
    carte.numeroSerie = serie;
    const fin = saisie.redemarrer();
    await jusqua(() => session.etat.tache?.type === 'redemarrage');
    assert.equal(session.etat.lancement, garde ? lancement : null);
    emettre(BANNIERE);
    await fin;
  });
}

// A program of the editor that runs and calls input().
function enProgramme(options) {
  const p = preparer(options);
  p.session.commencer('editeur');
  p.session.retenir({
    etape: 'programme',
    programmeParti: true,
    lancement: { projet: 'p1', fichiers: ['main.py'], enMemoire: true, clavier: true },
  });
  return p;
}

test('the answer to input() goes to the program that runs', async () => {
  const { ecrits, repl, saisie, session } = enProgramme();
  assert.equal(await saisie.envoyerLigne('Zoe'), true);
  assert.equal(await saisie.envoyerLigne(''), true);
  assert.equal(ecrits.join(''), 'Zoe\r\r');
  assert.deepEqual(repl.journal, [], 'the program is not interrupted');
  assert.equal(session.etat.etape, 'programme');
  assert.equal(session.etat.saisie, null);
});

test('an accent is refused, until the next answer', async () => {
  const { ecrits, saisie, session } = enProgramme();
  assert.equal(await saisie.envoyerLigne('Zoé'), false);
  assert.equal(session.etat.erreur, TEXTES.saisieRefusEntree);
  assert.deepEqual(ecrits, []);
  assert.equal(await saisie.envoyerLigne('Zoe'), true);
  assert.equal(session.etat.erreur, null);
});

test('nothing goes to a program that does not read the keyboard, or has not left yet', async () => {
  for (const autre of [{ lancement: { clavier: false } }, { programmeParti: false }]) {
    const { ecrits, saisie, session } = enProgramme();
    session.retenir(autre);
    assert.equal(await saisie.envoyerLigne('1'), false);
    assert.deepEqual(ecrits, []);
  }
});

test('the program ends between two lines: the rest is not typed at the prompt', async () => {
  const { carte, ecrits, saisie, session } = enProgramme();
  const { ecrireSerie } = carte;
  carte.ecrireSerie = async (octets) => {
    await ecrireSerie(octets);
    session.retenir({ etape: 'fini' });
  };
  assert.equal(await saisie.envoyerLigne('1\n2'), false);
  assert.equal(ecrits.join(''), '1\r');
});
