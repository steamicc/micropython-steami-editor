// The logic of the worker of the check, apart from the worker so that it runs in Node.
// charger(base): promise of compiler(texte) (creerCompilateur); repondre(message): posts to
// the page. Received through recevoir(): preparer { base }, verifier { numero, texte, curseur,
// candidate } (trancher.mjs).
// Sent: pret, or echec when the engine cannot be loaded; then reponse { numero, faute, enCours },
// or casse { numero } when the engine throws: it is not used again.
import { enCours } from './enCours.mjs';
import { trancher } from './trancher.mjs';

export function creerService({ charger, repondre }) {
  let base = null;
  let moteur = null; // promise of the compiler, null once the engine failed to load

  // Never rejects: a failure is told to the page, once.
  function demarrer() {
    return charger(base).catch((erreur) => {
      repondre({ type: 'echec', message: String(erreur?.message ?? erreur) });
      return null;
    });
  }

  async function verifier({ numero, texte, curseur, candidate }) {
    const compiler = await moteur;
    if (!compiler) return;
    let faute = null;
    let encours = false;
    try {
      faute = trancher(texte, candidate, compiler);
      if (faute && curseur !== null) encours = enCours(texte, faute, curseur, compiler);
    } catch {
      // An error of the engine (a RangeError on a very deep nesting, ...): its state may be
      // broken. The page ends this worker and makes a new one for the next request.
      repondre({ type: 'casse', numero });
      return;
    }
    repondre({ type: 'reponse', numero, faute, enCours: encours });
  }

  return function recevoir(message) {
    if (message.type === 'preparer') {
      base = message.base;
      moteur = demarrer();
      moteur.then((compiler) => {
        if (compiler) repondre({ type: 'pret' });
      });
    }
    if (message.type === 'verifier' && moteur) return verifier(message);
  };
}
