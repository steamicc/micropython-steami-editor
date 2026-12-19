// Object store of the service (S3 API), same contract as stockageMemoire.mjs:
// creer is "put if absent", remplacer is "put if the ETag still matches".
import { AwsV4Signer } from 'aws4fetch';

const PREFIXE = 'copies/';
const DELAI = 10 * 1000;

// Failure of the store. `statut` is the HTTP status, or 'reseau', 'delai',
// 'reponse' (unusable answer) or 'seau absent'. Never carries the number of a copy.
export class ErreurStockage extends Error {
  constructor(operation, statut) {
    super(`stockage : ${operation}, ${statut}`);
    this.name = 'ErreurStockage';
    this.operation = operation;
    this.statut = statut;
  }
}

// Signed request on the bucket, read to the end: { statut, entetes, octets }.
// Sent once, on purpose (AwsClient.fetch would retry on 5xx): a retried
// conditional PUT can meet its own first write and be answered 412.
export function creerAppelS3({
  adresse,
  region,
  seau,
  acces,
  secret,
  fetch = globalThis.fetch,
  delai = DELAI,
}) {
  const base = `${adresse.replace(/\/+$/, '')}/${seau}`;
  return async function appeler(operation, method, chemin, { headers, body } = {}) {
    const { url, ...requete } = await new AwsV4Signer({
      method,
      url: base + chemin,
      headers,
      body,
      accessKeyId: acces,
      secretAccessKey: secret,
      region,
      service: 's3',
    }).sign();
    const arret = new AbortController();
    const minuteur = setTimeout(() => arret.abort(), delai);
    try {
      const reponse = await fetch(url, { ...requete, redirect: 'manual', signal: arret.signal });
      const octets = new Uint8Array(await reponse.arrayBuffer());
      return { statut: reponse.status, entetes: reponse.headers, octets };
    } catch {
      // The original error may hold the URL: not kept, even as a cause.
      throw new ErreurStockage(operation, arret.signal.aborted ? 'delai' : 'reseau');
    } finally {
      clearTimeout(minuteur);
    }
  };
}

// 404 is also the answer for a bucket that does not exist (wrong S3_SEAU): it
// must not read as "no such copy".
function verifierSeau(operation, { statut, octets }) {
  if (statut === 404 && new TextDecoder().decode(octets).includes('<Code>NoSuchBucket</Code>')) {
    throw new ErreurStockage(operation, 'seau absent');
  }
}

const reussi = (statut) => statut >= 200 && statut < 300;

const ENTITES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decoderXml = (texte) =>
  texte.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (_, hexa, decimal, nom) =>
    nom
      ? ENTITES[nom.toLowerCase()]
      : String.fromCodePoint(parseInt(hexa ?? decimal, hexa ? 16 : 10)),
  );

// Text of the first <nom> element, or undefined.
const champ = (xml, nom) => xml.match(new RegExp(`<${nom}>([^<]*)</${nom}>`))?.[1];

// One page of ListObjectsV2. Throws rather than count too little.
function lirePage(xml) {
  const illisible = () => new ErreurStockage('lister', 'reponse');
  const tronquee = champ(xml, 'IsTruncated');
  const suite = champ(xml, 'NextContinuationToken');
  const entiere = xml.includes('<ListBucketResult') && xml.includes('</ListBucketResult>');
  if (!entiere || !['true', 'false'].includes(tronquee)) throw illisible();
  if (tronquee === 'true' && !suite) throw illisible();
  const objets = [];
  for (const [, contenu] of xml.matchAll(/<Contents>(.*?)<\/Contents>/gs)) {
    const id = champ(contenu, 'Key')?.match(/^copies\/([0-9a-f]{32})$/)?.[1];
    // Foreign key: not a copy.
    if (!id) continue;
    const taille = champ(contenu, 'Size');
    const date = Date.parse(champ(contenu, 'LastModified'));
    if (!/^\d+$/.test(taille) || Number.isNaN(date)) throw illisible();
    objets.push({ id, taille: Number(taille), date });
  }
  return { objets, suite: tronquee === 'true' ? decoderXml(suite) : null };
}

// `taillePage` (objects per page of lister) is for the trial of a store.
export function creerStockageS3({ taillePage, ...acces }) {
  const appeler = creerAppelS3(acces);

  // false when the condition is refused (412), or lost against another write (409).
  async function ecrire(operation, id, octets, meta, condition, refus) {
    const headers = { ...condition, 'Content-Type': 'application/octet-stream' };
    for (const [nom, valeur] of Object.entries(meta)) headers[`x-amz-meta-${nom}`] = valeur;
    const reponse = await appeler(operation, 'PUT', `/${PREFIXE}${id}`, { headers, body: octets });
    verifierSeau(operation, reponse);
    const { statut } = reponse;
    if (refus.includes(statut)) return false;
    if (!reussi(statut)) throw new ErreurStockage(operation, statut);
    return true;
  }

  return {
    creer: (id, octets, meta) =>
      ecrire('creer', id, octets, meta, { 'If-None-Match': '*' }, [409, 412]),

    // 404: the object went away since the ETag was read.
    remplacer: (id, octets, meta, etag) =>
      ecrire('remplacer', id, octets, meta, { 'If-Match': etag }, [404, 409, 412]),

    async lire(id) {
      const reponse = await appeler('lire', 'GET', `/${PREFIXE}${id}`);
      verifierSeau('lire', reponse);
      const { statut, entetes, octets } = reponse;
      if (statut === 404) return null;
      if (!reussi(statut)) throw new ErreurStockage('lire', statut);
      const date = Date.parse(entetes.get('last-modified'));
      // Without a date the copy would never expire.
      if (Number.isNaN(date)) throw new ErreurStockage('lire', 'reponse');
      const meta = { etat: entetes.get('x-amz-meta-etat') };
      const empreinte = entetes.get('x-amz-meta-empreinte');
      if (empreinte !== null) meta.empreinte = empreinte;
      return { octets, meta, etag: entetes.get('etag'), date };
    },

    async *lister() {
      let suite = null;
      do {
        const parametres = new URLSearchParams({ 'list-type': '2', prefix: PREFIXE });
        if (taillePage) parametres.set('max-keys', taillePage);
        if (suite) parametres.set('continuation-token', suite);
        const { statut, octets } = await appeler('lister', 'GET', `?${parametres}`);
        if (!reussi(statut)) throw new ErreurStockage('lister', statut);
        const page = lirePage(new TextDecoder().decode(octets));
        yield* page.objets;
        suite = page.suite;
      } while (suite);
    },
  };
}
