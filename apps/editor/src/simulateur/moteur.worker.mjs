// The worker of the simulator: one engine, which runs one program.
// Received: preparer { tampon, stockage, base }, then executer { fichiers, jacdac }, and
// commander { texte, mode, fichiers, jacdac } as often as wanted (moteur.mjs). tampon: that of
// creerMemoire(), stockage: the tampon of its stockage; base: the absolute URL of the folder simulateur/ of the site.
// Sent: pret, or echec { message } when the engine cannot be loaded; then
// sortie { texte }, which the page acknowledges, annonce { etat }, what the radio advertises
// from now on (air.mjs), lien { a, message }, a message of a connection for the board a
// (liaison.mjs), place, when the queue of those that come has room again, son, when there are
// notes of the buzzer to read (memoire.mjs), clavier { attend }, when the program looks at
// the keyboard, or starts or stops waiting for a line, and fin { raison, perdu }, raison
// 'normale' or 'erreur', after each.
import { confiner } from './confinement.mjs';
import { coteMoteur } from './memoire.mjs';
import { creerMoteur } from './moteur.mjs';

// In a variable: confiner() takes it away from the rest.
const poster = self.postMessage.bind(self);
const envoyer = (type, donnees = {}) => poster({ type, ...donnees });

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
      sortie: (texte) => envoyer('sortie', { texte }),
      annoncer: (etat) => envoyer('annonce', { etat }),
      transmettre: (a, message) => envoyer('lien', { a, message }),
      reclamer: () => envoyer('place'),
      sonner: () => envoyer('son'),
      ecouterClavier: (attend) => envoyer('clavier', { attend }),
    });
    confiner();
    envoyer('pret');
  } catch (err) {
    envoyer('echec', { message: String(err?.message ?? err) });
  }
}

const finir = ({ fin, perdu }) => envoyer('fin', { raison: fin, perdu });

self.addEventListener('message', ({ data }) => {
  if (data.type === 'preparer') preparer(data);
  if (data.type === 'executer') finir(moteur.executer(data.fichiers, data));
  if (data.type === 'commander') finir(moteur.commander(data.texte, data));
});
