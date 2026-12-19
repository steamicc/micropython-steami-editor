// Plays the contract of the store on a real bucket, then erases its objects:
//   node apps/partage/scripts/essai-stockage.mjs
// with the S3_* variables of the service. To run before opening the service.
import { randomBytes } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { setTimeout as attendre } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { lireConfigurationS3 } from '../src/configuration.mjs';
import { creerAppelS3, creerStockageS3, ErreurStockage } from '../src/stockageS3.mjs';

// Dates of objects have a resolution of one second.
const ATTENTE = 1500;
// Concurrent writes: a race that a store loses only now and then must show.
const TOURS = 5;
const ECRIVAINS = [1, 2, 3, 4];
const MARQUE = { etat: 'supprimee' };

// The list of what is missing (empty: the store fits). `effacer(id)` erases an
// object: not in the contract, the service never does it.
export async function essayerStockage({ stockage, effacer, attente = ATTENTE }) {
  const manques = [];
  const ids = [];
  const meta = { etat: 'copie', empreinte: randomBytes(32).toString('hex') };
  const octets = new Uint8Array(randomBytes(1048576));

  const nouveau = () => {
    ids.push(randomBytes(16).toString('hex'));
    return ids.at(-1);
  };
  const verifier = (vrai, manque) => {
    if (!vrai) manques.push(manque);
  };
  const memeContenu = (objet, attendu, etat) =>
    objet !== null && objet.meta.etat === etat && Buffer.compare(objet.octets, attendu) === 0;
  const compter = (resultats) => resultats.filter(Boolean).length;
  // A failing step does not prevent the next ones.
  async function etape(nom, essai) {
    try {
      await essai();
    } catch (erreur) {
      manques.push(`${nom} : ${erreur.message}`);
    }
  }
  async function ranger() {
    const id = nouveau();
    await stockage.creer(id, octets.subarray(0, 64), meta);
    return id;
  }

  try {
    await etape('création', async () => {
      const id = nouveau();
      verifier((await stockage.lire(id)) === null, 'création : un objet absent est rendu');
      verifier(await stockage.creer(id, octets, meta), 'création : refusée');
      const objet = await stockage.lire(id);
      verifier(memeContenu(objet, octets, 'copie'), 'création : objet de 1 Mio mal relu');
      verifier(objet?.meta.empreinte === meta.empreinte, 'création : empreinte mal relue');
      const refuse = !(await stockage.creer(id, octets.subarray(0, 64), meta));
      verifier(refuse, 'doublon : accepté (If-None-Match ignoré)');
      verifier(memeContenu(await stockage.lire(id), octets, 'copie'), 'doublon : objet écrasé');
    });
    await etape('créations concurrentes', async () => {
      const reussies = [];
      for (let tour = 0; tour < TOURS; tour += 1) {
        const id = nouveau();
        const creer = (n) => stockage.creer(id, octets.subarray(0, 64 * n), meta);
        reussies.push(compter(await Promise.all(ECRIVAINS.map(creer))));
      }
      const juste = reussies.every((n) => n === 1);
      verifier(juste, `créations concurrentes : ${reussies} réussies au lieu d’une par tour`);
    });
    await etape('réécritures concurrentes', async () => {
      const reussies = [];
      for (let tour = 0; tour < TOURS; tour += 1) {
        const id = await ranger();
        const { etag } = await stockage.lire(id);
        // None writes the bytes already there: their ETag would not change, and a
        // second success would be right.
        const ecrire = (n) => stockage.remplacer(id, octets.subarray(0, 64 * (n + 1)), meta, etag);
        reussies.push(compter(await Promise.all(ECRIVAINS.map(ecrire))));
      }
      const juste = reussies.every((n) => n === 1);
      verifier(juste, `réécritures concurrentes : ${reussies} réussies au lieu d’une par tour`);
    });
    await etape('suppression contre réécriture', async () => {
      const id = await ranger();
      const { etag } = await stockage.lire(id);
      const vide = new Uint8Array(0);
      verifier(await stockage.remplacer(id, vide, MARQUE, etag), 'suppression : marque refusée');
      const refuse = !(await stockage.remplacer(id, octets.subarray(0, 64), meta, etag));
      verifier(refuse, 'suppression : une réécriture périmée passe (If-Match ignoré)');
      const marque = memeContenu(await stockage.lire(id), vide, 'supprimee');
      verifier(marque, 'suppression : la marque n’est pas restée');
      const absent = await stockage.remplacer(nouveau(), vide, MARQUE, etag);
      verifier(!absent, 'réécriture : un objet absent est créé');
    });
    await etape('date', async () => {
      const id = await ranger();
      const avant = await stockage.lire(id);
      await attendre(attente);
      await stockage.remplacer(id, avant.octets, avant.meta, avant.etag);
      const apres = await stockage.lire(id);
      verifier(apres.date > avant.date, 'date : non remise à zéro par la réécriture');
      verifier(Math.abs(apres.date - Date.now()) < 5 * 60 * 1000, 'date : loin de l’heure d’ici');
    });
    await etape('liste', async () => {
      const attendus = new Map();
      for (let i = 0; i < 3; i += 1) attendus.set(await ranger(), 64);
      for await (const { id, taille } of stockage.lister()) {
        if (attendus.get(id) === taille) attendus.delete(id);
      }
      verifier(attendus.size === 0, `liste : ${attendus.size} objets sur 3 absents ou faux`);
    });
  } finally {
    const effacements = await Promise.allSettled(ids.map(effacer));
    const echecs = effacements.filter(({ status }) => status === 'rejected').length;
    verifier(echecs === 0, `effacement : ${echecs} objets d’essai restent dans le seau`);
  }
  return manques;
}

async function principal() {
  const s3 = lireConfigurationS3(process.env);
  const appeler = creerAppelS3(s3);
  const manques = await essayerStockage({
    // Two objects per page: the list has to follow several pages.
    stockage: creerStockageS3({ ...s3, taillePage: 2 }),
    async effacer(id) {
      const { statut } = await appeler('effacer', 'DELETE', `/copies/${id}`);
      if (statut !== 204 && statut !== 200 && statut !== 404) {
        throw new ErreurStockage('effacer', statut);
      }
    },
  });
  if (manques.length === 0) {
    console.log('conforme');
  } else {
    console.log(`non conforme :\n${manques.map((manque) => `- ${manque}`).join('\n')}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  principal().catch((erreur) => {
    console.error(`essai-stockage : ${erreur.message}`);
    process.exit(1);
  });
}
