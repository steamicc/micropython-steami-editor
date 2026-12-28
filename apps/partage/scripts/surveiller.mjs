// Checks the service in production, for .github/workflows/surveiller-partage.yml:
//   node apps/partage/scripts/surveiller.mjs
// It only reads, and creates nothing in the store: a key that can no longer write is not seen.
import { randomBytes } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { setTimeout as attendre } from 'node:timers/promises';
import { connect } from 'node:tls';
import { fileURLToPath } from 'node:url';

// The two editors: those of the variable ORIGINES of the container.
const ORIGINES = ['https://python.steami.cc', 'https://makecode.steami.cc'];
const JOUR = 24 * 60 * 60 * 1000;
// Let's Encrypt certificates last 90 days and are renewed about 30 days before the end.
const JOURS_CERTIFICAT = 14;
// The instance may be asleep, then counts the store: about a minute in all. A short
// network failure does not raise an alarm either.
const ESSAIS = 7;
const PAUSE = 10 * 1000;
const DELAI = 15 * 1000;

// The end of the certificate of an https address, as a date in ms.
export function finCertificat(adresse) {
  const { hostname, port } = new URL(adresse);
  return new Promise((resoudre, rejeter) => {
    const prise = connect({ host: hostname, port: port || 443, servername: hostname }, () => {
      resoudre(Date.parse(prise.getPeerCertificate().valid_to));
      prise.end();
    });
    prise.setTimeout(DELAI, () => prise.destroy(new Error('délai dépassé')));
    prise.on('error', rejeter);
  });
}

// The list of what is wrong (empty: all is well).
export async function surveiller({
  adresse,
  fetch = globalThis.fetch,
  certificat = finCertificat,
  pause = attendre,
  maintenant = Date.now,
}) {
  const demander = (chemin, origine = ORIGINES[0]) =>
    fetch(`${adresse}${chemin}`, {
      headers: { Origin: origine },
      signal: AbortSignal.timeout(DELAI),
    });

  async function sante() {
    const reponse = await demander('/sante');
    if (reponse.headers.get('X-Partage') !== '1') {
      return `/sante : réponse ${reponse.status} qui ne vient pas du service`;
    }
    if (reponse.status !== 200) return `/sante : réponse ${reponse.status}`;
    const { pret } = await reponse.json();
    return pret === true ? null : '/sante : le service n’arrive pas à compter le stockage';
  }

  // A number that nobody has: the answer needs the store.
  async function lecture(origine) {
    const reponse = await demander(`/v1/copies/${randomBytes(16).toString('hex')}`, origine);
    const { erreur } = await reponse.json();
    if (reponse.status !== 404 || erreur !== 'absente') {
      return `lecture : réponse ${reponse.status} ${erreur} au lieu de 404 absente`;
    }
    const permise = reponse.headers.get('Access-Control-Allow-Origin') === origine;
    return permise ? null : `lecture : ${origine} n’est pas une origine permise`;
  }

  async function validite() {
    const jours = ((await certificat(adresse)) - maintenant()) / JOUR;
    // NaN (no date) is a failure too.
    return jours >= JOURS_CERTIFICAT ? null : `certificat : encore ${Math.floor(jours)} jours`;
  }

  async function verifier(nom, essai) {
    let manque;
    for (let n = 0; n < ESSAIS; n += 1) {
      if (n > 0) await pause(PAUSE);
      manque = await essai().catch((e) => `${nom} : ${e.cause?.code ?? e.message}`);
      if (!manque) return null;
    }
    return manque;
  }

  const manques = [];
  // In this order: the first one wakes the service up.
  manques.push(await verifier('sante', sante));
  for (const origine of ORIGINES) {
    manques.push(await verifier(`lecture depuis ${origine}`, () => lecture(origine)));
  }
  manques.push(await validite().catch((e) => `certificat : ${e.code ?? e.message}`));
  return manques.filter(Boolean);
}

async function principal() {
  const fichier = new URL('../../editor/epinglage/partage.json', import.meta.url);
  const { adresse } = JSON.parse(readFileSync(fichier, 'utf8'));
  if (!adresse) {
    console.log('Partage fermé : rien à vérifier.');
    return;
  }
  const manques = await surveiller({ adresse });
  for (const manque of manques) console.log(`::error title=${adresse}::${manque}`);
  if (manques.length > 0) process.exitCode = 1;
  else console.log(`${adresse} : tout va bien.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  principal().catch((erreur) => {
    console.error(`surveiller : ${erreur.message}`);
    process.exit(1);
  });
}
