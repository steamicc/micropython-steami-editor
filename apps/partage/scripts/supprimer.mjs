// Deletes a reported copy, straight in the store:
//   node apps/partage/scripts/supprimer.mjs '<link>'
// with the S3_* variables of the service. Never shows the slug.
import { once } from 'node:events';
import { realpathSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { deriver } from '../../editor/src/partage/chiffrement.mjs';
import { lireConfigurationS3 } from '../src/configuration.mjs';
import { creerStockageS3 } from '../src/stockageS3.mjs';

const ESSAIS = 5;

// The slug of a full link, of "#p=<slug>" or alone; null otherwise.
export function extraireSlug(texte = '') {
  return texte.trim().match(/(?:^|#p=)([A-Za-z0-9]{22})(?![A-Za-z0-9])/)?.[1] ?? null;
}

// true when the copy is deleted at the end (or already was).
export async function supprimerCopie({ lien, stockage, demander, afficher }) {
  const slug = extraireSlug(lien);
  if (!slug) {
    afficher('Lien invalide : lien complet, #p=… ou les 22 caractères attendus.');
    return false;
  }
  const { id } = await deriver(slug);
  let objet = await stockage.lire(id);
  if (!objet) {
    afficher('Aucune copie pour ce lien.');
    return false;
  }
  const date = new Date(objet.date).toISOString();
  if (objet.meta.etat === 'supprimee') {
    afficher(`Copie déjà supprimée le ${date}.`);
    return true;
  }
  afficher(`Copie de ${objet.octets.length} octets, écrite ou renouvelée le ${date}.`);
  if ((await demander('Taper oui pour supprimer définitivement : ')).trim() !== 'oui') {
    afficher('Rien n’a été supprimé.');
    return false;
  }
  for (let essai = 0; essai < ESSAIS; essai += 1) {
    if (await stockage.remplacer(id, new Uint8Array(0), { etat: 'supprimee' }, objet.etag)) {
      afficher('Copie supprimée.');
      return true;
    }
    // Changed meanwhile (renewed, deleted by its author, erased): read again.
    objet = await stockage.lire(id);
    if (!objet || objet.meta.etat === 'supprimee') {
      afficher('Copie supprimée entre-temps.');
      return true;
    }
  }
  afficher('Suppression impossible pour l’instant : relancer la commande.');
  return false;
}

// Opened only to ask: opened earlier, it would lose an answer given by a pipe.
async function demander(question) {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    // A closed input counts as a refusal.
    const fermee = once(terminal, 'close').then(() => '');
    return await Promise.race([terminal.question(question), fermee]);
  } finally {
    terminal.close();
  }
}

async function principal() {
  const fait = await supprimerCopie({
    lien: process.argv[2],
    stockage: creerStockageS3(lireConfigurationS3(process.env)),
    demander,
    afficher: (texte) => console.log(texte),
  });
  if (!fait) process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  principal().catch((erreur) => {
    console.error(`supprimer : ${erreur.message}`);
    process.exit(1);
  });
}
