// What a program uses of the simulated board, as the page of the demo wants it with the program
// (messages.mjs). The wiki runs this under Node when it is built, so that no reader downloads the
// reading of Python: outils/lecture.mjs of the archive (scripts/archive-demo.mjs).
import { lireProgramme as lireUsages } from '../src/simulateur/capteursUtilises.mjs';
import { lireProjet } from '../src/simulateur/lecture.mjs';

// The names of tone() in the library. no_tone() alone makes no sound.
const SONS = ['steami.tone', 'steami.buzzer.tone'];
const joueUnSon = ({ chemins, appels }) =>
  chemins.some((c) => SONS.includes(c)) ||
  (chemins.includes('steami.*') && appels.some(({ nom, sur }) => nom === 'tone' && !sur));

// fichiers: [{ nom, contenu }]. Gives { capteurs, radio, jacdac, modulesJacdac, fichierUsb, son }.
export function lireProgramme(fichiers) {
  const { capteurs, radio, jacdac, modulesJacdac, fichierUsb } = lireUsages(fichiers);
  const son = lireProjet(fichiers).some(joueUnSon);
  return { capteurs, radio, jacdac, modulesJacdac, fichierUsb, son };
}
