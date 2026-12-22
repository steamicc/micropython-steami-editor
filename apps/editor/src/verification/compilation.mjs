import { sansCodeMachine } from '../simulateur/codeMachine.mjs';

// The end of the trace of a refusal: its line, then its kind and its message. The part
// ", in <...>" only exists for the refusals found once the whole text is read.
const REFUS =
  /File "main\.py", line (\d+)(, in [^\n]*)?\n(SyntaxError|IndentationError): ([^\n]*)\s*$/;

const DANS_LE_SENS = new WeakSet();

// mp: an engine of MicroPython. Gives compiler(texte): null when the text is accepted,
// else { ligne, type, message }. The text is compiled, never run.
export function creerCompilateur(mp) {
  return function compiler(texte) {
    // Machine code is not a mistake: the simulator runs it as plain Python.
    mp.globals.set('code', sansCodeMachine(texte));
    try {
      mp.runPython("compile(code,'main.py','exec')");
      return null;
    } catch (erreur) {
      // An error of the engine itself is not a refusal of the program.
      if (typeof erreur?.type !== 'string') throw erreur;
      const trouve = REFUS.exec(String(erreur.message));
      if (!trouve || trouve[4] === 'invalid micropython decorator') return null;
      const refus = { ligne: Number(trouve[1]), type: trouve[3], message: trouve[4] };
      if (trouve[2]) DANS_LE_SENS.add(refus);
      return refus;
    }
  };
}

// Whether the refusal is about the meaning, which MicroPython only finds once the whole
// text is read ('return' outside function, ...).
export function estDansLeSens(refus) {
  return DANS_LE_SENS.has(refus);
}
