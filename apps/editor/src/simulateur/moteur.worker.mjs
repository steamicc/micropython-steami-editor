// The worker of the simulator: one engine, which runs one program.
// Received: preparer { tampon, stockage, base }, then executer { fichiers, jacdac, externes,
// observer, pas }, and
// commander { texte, mode, fichiers, jacdac, externes } as often as wanted (moteur.mjs), externes
// left out when the page has no module of its own. tampon: that of creerMemoire(), stockage: the
// tampon of its stockage; base: the absolute URL of the folder simulateur/ of the site.
// Sent: the messages of courrier.mjs; pret, or echec, first, then a fin after each program or line.
import { confiner } from './confinement.mjs';
import { creerCourrier } from './courrier.mjs';
import { coteMoteur } from './memoire.mjs';
import { creerMoteur } from './moteur.mjs';

// Bound now: confiner() takes postMessage away from the rest.
const courrier = creerCourrier(self.postMessage.bind(self));

async function charger(base) {
  const [{ loadMicroPython }, reponse] = await Promise.all([
    import(/* @vite-ignore */ new URL('micropython.mjs', base).href),
    fetch(new URL('lib.json', base).href),
  ]);
  if (!reponse.ok) throw new Error(`lib.json: HTTP ${reponse.status}`);
  const { fichiers } = await reponse.json();
  return { loadMicroPython, fichiers };
}

let moteur = null;

async function preparer({ tampon, stockage, base }) {
  try {
    moteur = await creerMoteur({
      memoire: coteMoteur(tampon),
      stockage,
      charger: () => charger(base),
      courrier,
    });
    confiner();
    courrier.pret();
  } catch (err) {
    courrier.echec(String(err?.message ?? err));
  }
}

self.addEventListener('message', ({ data }) => {
  if (data.type === 'preparer') preparer(data);
  if (data.type === 'executer') courrier.fin(moteur.executer(data.fichiers, data));
  if (data.type === 'commander') courrier.fin(moteur.commander(data.texte, data));
});
