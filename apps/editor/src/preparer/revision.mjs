// The revision code of a board, in the configuration zone of its DAPLink (1 KB of
// JSON that survives MicroPython): « Préparer les cartes » writes it on a V1c that
// has none. Everything else in the zone (name, calibrations) is kept byte for byte:
// the code is inserted in the text, which is never written again from its values.
//
// Nothing is written on a V1a or a V1b, which their sensors cannot tell apart, nor
// when the code of the zone is not the one of the sensors, nor over a zone that is
// not JSON: the teacher is told (decisionRevision).
//
// The zone is flash: it is erased, then written. A copy of it is first kept in the
// browser (copiesZone.mjs), for a board that leaves in between (configurerRevision).
import { TEXTES } from '../textes/fr.mjs';

// V1c (3), series (1): a prototype (130) cannot be told from its sensors.
export const REVISION_V1C = 131;
// daplink_bridge CONFIG_SIZE; steami_config wants its JSON to be shorter.
const TAILLE_ZONE = 1024;
// « {} », for the copy.
const ZONE_VIDE = '7b7d';

// The sensors are the PROBES of the package steami: (address, register, IDs).
// The zone is read twice: a first reading may fail without saying so.
export const COMMANDE_LECTURE = `def _c():
 from machine import I2C
 from daplink_bridge import DaplinkBridge
 from binascii import hexlify
 i=I2C('I2CINT')
 for a,r,v,n in ((0x76,0xD0,(0x60,),'V1c'),(0x5F,0x0F,(0xBC,),'V1ab'),(0x5D,0x0F,(0xB3,),'V1ab'),(0x39,0x92,(0xAB,0x9C,0xA8),'V1ab')):
  try:
   if i.readfrom_mem(a,r,1)[0] in v:
    print('CAPTEURS',n)
    break
  except OSError:
   pass
 b=DaplinkBridge(i)
 if not b.has_config_zone():
  print('ZONE absente')
  return
 z=b.read_config()
 if z!=b.read_config():
  raise OSError('zone')
 print('ZONE <'+hexlify(z).decode()+'>')
try:
 _c()
finally:
 del _c
`;

const enHexa = (octets) => [...octets].map((o) => o.toString(16).padStart(2, '0')).join('');
const deHexa = (texte) => Uint8Array.from(texte.match(/../g) ?? [], (h) => Number.parseInt(h, 16));

// avant: what the zone must still hold, or nothing is erased.
export const commandeEcriture = (avant, apres) => `def _c():
 from machine import I2C
 from daplink_bridge import DaplinkBridge
 from binascii import hexlify,unhexlify
 b=DaplinkBridge(I2C('I2CINT'))
 z=unhexlify('${enHexa(avant)}')
 if not b.has_config_zone() or b.read_config()!=z or b.read_config()!=z:
  raise OSError('zone')
 print('EFFACE')
 b.clear_config()
 b.write_config(unhexlify('${enHexa(apres)}'))
 print('ZONE <'+hexlify(b.read_config()).decode()+'>')
try:
 _c()
finally:
 del _c
`;

const zoneDe = (sortie) => {
  const hexa = /^ZONE <((?:[0-9a-f]{2})*)>\s*$/m.exec(sortie);
  return hexa && deHexa(hexa[1]);
};

// ms. A full zone is written in 40 pieces of at least 50 ms each.
export const DELAIS_REVISION = Object.freeze({ lecture: 10_000, ecriture: 30_000 });

// repl.executer waits for ever when the board leaves or stays silent. Gives { sortie,
// fini }: fini is false when the end of the command is not known.
async function executer(repl, code, { delai, surPerte }) {
  let sortie = '';
  let minuterie = null;
  let oublier = null;
  const surSortie = (texte) => {
    sortie += texte;
  };
  const perdue = new Promise((resoudre) => {
    oublier = surPerte(() => resoudre('perdue'));
    minuterie = setTimeout(() => resoudre('expire'), delai);
  });
  const faite = repl.executer(code, { surSortie }).then(
    ({ arrete }) => (arrete ? 'arretee' : 'finie'),
    () => 'perdue',
  );
  const fin = await Promise.race([faite, perdue]);
  clearTimeout(minuterie);
  oublier?.();
  if (fin === 'expire') await repl.arreter().catch(() => {});
  return { sortie, fini: fin === 'finie' };
}

const SANS_PERTE = () => () => {};

// { capteurs: 'V1c' | 'V1ab' | null, zone: bytes, or null without a zone }, null when
// it could not be read.
export async function lireZone(
  repl,
  { delai = DELAIS_REVISION.lecture, surPerte = SANS_PERTE } = {},
) {
  const { sortie } = await executer(repl, COMMANDE_LECTURE, { delai, surPerte });
  const zone = zoneDe(sortie);
  if (!zone && !/^ZONE absente\s*$/m.test(sortie)) return null;
  return { capteurs: /^CAPTEURS (\w+)\s*$/m.exec(sortie)?.[1] ?? null, zone };
}

// The settings of the zone: {} when it is empty, null when it is not a JSON object.
function reglages(zone) {
  if (!zone.length) return {};
  try {
    const objet = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(zone));
    return objet && typeof objet === 'object' && !Array.isArray(objet) ? objet : null;
  } catch {
    return null;
  }
}

// The family of a code, as decode_revision of steami: 110 and 111 are V1a, 120 and
// 121 V1b, 130 and 131 V1c; null for any other value.
function famille(code) {
  if (!Number.isInteger(code) || code < 100 || code > 199) return null;
  return { 1: 'V1ab', 2: 'V1ab', 3: 'V1c' }[Math.floor(code / 10) % 10] ?? null;
}

// The same zone with the code first.
export function avecRevision(zone, code = REVISION_V1C) {
  const vide = !Object.keys(reglages(zone)).length;
  const ajout = new TextEncoder().encode(`{"rev":${JSON.stringify(code)}${vide ? '}' : ','}`);
  if (vide) return ajout;
  return Uint8Array.from([...ajout, ...zone.subarray(zone.indexOf(0x7b) + 1)]);
}

// What to do of a board: { ecrire: bytes } or { version, note }. version: the code read,
// as text, « aucune », or null when it is not known; note: what the teacher is told.
export function decisionRevision({ capteurs, zone }) {
  if (!zone) return { version: null, note: TEXTES.revisionSansZone };
  const objet = reglages(zone);
  if (!objet) return { version: null, note: TEXTES.revisionIllisible };
  if ('rev' in objet) {
    const version = String(objet.rev);
    const attendue = famille(objet.rev);
    if (!attendue) return { version, note: TEXTES.revisionInconnue(version) };
    if (!capteurs) return { version, note: TEXTES.revisionNonVerifiee(version) };
    return { version, note: attendue === capteurs ? null : TEXTES.revisionContraire(version) };
  }
  const version = TEXTES.revisionAucune;
  if (capteurs === 'V1ab') return { version, note: TEXTES.revisionV1ab };
  if (capteurs !== 'V1c') return { version, note: TEXTES.revisionCapteurs };
  const ecrire = avecRevision(zone);
  if (ecrire.length >= TAILLE_ZONE) return { version, note: TEXTES.revisionPleine };
  return { version, ecrire };
}

// The same zone, with the settings of the copy that it lacks at its end.
function completer(zone, copie) {
  const presents = reglages(zone);
  const ajout = Object.entries(reglages(copie))
    .filter(([cle]) => !(cle in presents))
    .map(([cle, valeur]) => `,${JSON.stringify(cle)}:${JSON.stringify(valeur)}`)
    .join('');
  return Uint8Array.from([
    ...zone.subarray(0, zone.lastIndexOf(0x7d)),
    ...new TextEncoder().encode(`${ajout}}`),
  ]);
}

// What the copy puts back in the zone, or null when there is nothing to put back.
function aRemettre(zone, copie) {
  const presents = reglages(zone);
  if (!presents) {
    // Cut by the writing that kept the copy? Any other text is not ours.
    const hexa = enHexa(zone);
    const notre = [copie, avecRevision(copie)].some((z) => enHexa(z).startsWith(hexa));
    return notre ? copie : null;
  }
  const cles = Object.keys(presents);
  if (Object.keys(reglages(copie)).every((cle) => cle in presents)) return null;
  if (!cles.length) return copie;
  // Written on another computer meanwhile.
  if (cles.length === 1 && cles[0] === 'rev') return avecRevision(copie, presents.rev);
  return completer(zone, copie);
}

const memes = (a, b) => Boolean(a && b) && enHexa(a) === enHexa(b);

// Reads the zone of a board at rest (repl), and writes the code if it is to be.
// - copies: { lire(): hex or null, garder(hex or null): true once it is really kept }.
//   What a copy left by a run that did not end has, and the zone lacks, is put back;
//   the copy is dropped only once all its settings are read in the zone;
// - surEcriture(): the board must not be unplugged from now on;
// - abandonne(): true when nothing may be written any more;
// - surPerte(fn): calls fn when the board leaves, gives what stops it.
// Gives { avant, apres, ecrite, note, echec, abandon }: avant and apres, the codes as
// text. echec: settings may be missing from the board, their copy is still there.
export async function configurerRevision(
  repl,
  { copies, surEcriture, abandonne = () => false, surPerte = SANS_PERTE, delais },
) {
  const { lecture, ecriture } = { ...DELAIS_REVISION, ...delais };
  const bilan = {
    avant: null,
    apres: null,
    ecrite: false,
    note: null,
    echec: false,
    abandon: false,
  };
  const lire = () => lireZone(repl, { delai: lecture, surPerte });
  // A timer of the program that ran could use the bus between a command of the bridge
  // and its answer.
  const auRepos = await repl.arreter().catch(() => false);
  const lue = auRepos ? await lire() : null;
  const texteCopie = copies.lire();
  // Only JSON objects are kept.
  const copie = texteCopie && reglages(deHexa(texteCopie)) ? deHexa(texteCopie) : null;
  if (!lue?.zone) {
    // A DAPLink that did not answer also says that it has no zone.
    if (copie) return { ...bilan, echec: true };
    return { ...bilan, note: lue ? TEXTES.revisionSansZone : TEXTES.revisionNonLue };
  }

  const remise = copie && aRemettre(lue.zone, copie);
  const decision = decisionRevision({ capteurs: lue.capteurs, zone: remise ?? lue.zone });
  const { version, note = null } = decision;
  const sansEcrire = { ...bilan, avant: version, apres: version, note };
  const enZone = reglages(lue.zone);
  if (copie && !remise && enZone) copies.garder(null);
  const ecrire = decision.ecrire ?? remise;
  if (!ecrire) return sansEcrire;
  if (abandonne()) return { ...bilan, abandon: true };
  // Never empty, so that a zone cut at its first writing is known as such.
  const aGarder = enHexa(remise ?? lue.zone) || ZONE_VIDE;
  const perdable = Object.keys(enZone ?? {}).some((cle) => cle !== 'rev');
  if (aGarder !== texteCopie && !copies.garder(aGarder) && perdable) {
    return { ...sansEcrire, note: TEXTES.revisionSansCopie, echec: Boolean(remise) };
  }

  surEcriture();
  // Twice at most. The second one starts from what the first one left: the zone is ours
  // once the command said that it erases it, which it does only on what was read here.
  // Otherwise, this reading was wrong: the real settings must not be written over.
  let enPlace = lue.zone;
  let efface = false;
  for (let essai = 0; essai < 2; essai++) {
    const { sortie, fini } = await executer(repl, commandeEcriture(enPlace, ecrire), {
      delai: ecriture,
      surPerte,
    });
    efface ||= !fini || /^EFFACE\s*$/m.test(sortie);
    const relue = zoneDe(sortie) ?? (fini ? (await lire())?.zone : null);
    if (memes(relue, ecrire)) {
      copies.garder(null);
      const apres = decision.ecrire ? String(REVISION_V1C) : version;
      return { ...bilan, avant: version, apres, ecrite: apres !== version, note };
    }
    if (!relue || (!efface && !memes(relue, enPlace))) break;
    enPlace = relue;
  }
  if (!efface && !remise) {
    copies.garder(null);
    return { ...bilan, note: TEXTES.revisionNonLue };
  }
  return { ...bilan, avant: version, echec: true };
}
