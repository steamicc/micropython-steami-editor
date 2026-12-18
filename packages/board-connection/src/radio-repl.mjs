// Lecture, par MicroPython, des versions du FUS et de la pile radio du
// coprocesseur : une seule exécution en REPL brut, sans effet sur la carte
// (pas de redémarrage, pas d'activation du BLE).
//
// `stm.rfcore_fw_version(id)` (ports/stm32/rfcore.c) rend un tuple de 5
// entiers lu dans la table d'information du coprocesseur, déjà remplie au
// démarrage : (majeur, mineur, sous-version, build >> 4, build & 15). id : 0
// pour le FUS, 1 pour la pile. Il lève OSError si la table est invalide.
//
// La taille de la pile (secteurs de 4 Ko) et son type sont lus à part, dans la
// même table, par `stm.mem32` : adresse de la table de référence IPCC
// (SRAM2A + IPCCDBA * 4, IPCCDBA lu dans FLASH_IPCCBR, 0x5800403C), puis, selon que le
// FUS ou la pile tourne, `ws_memorysize` / `ws_ble_info` ou `fw_memorysize` /
// `fw_infostack`. Cette partie est facultative : toute exception ou valeur
// invraisemblable laisse `secteurs` et `type` à null.
import { decisionFus, decisionPile } from './pile-radio-logique.mjs';

export const COMMANDE_RADIO = [
  'def _r():',
  ' import stm',
  " print('FUS',stm.rfcore_fw_version(0))",
  " print('PILE',stm.rfcore_fw_version(1))",
  ' try:',
  '  m=stm.mem32',
  // FLASH_IPCCBR, confirmé sur la V1c : valeur signée (-0x4000), 14 bits de poids faible à 0.
  '  a=0x20030000+(m[0x5800403c]&0x3fff)*4',
  '  if 0x20030000<=a<0x20038000:',
  '   d=m[a]',
  '   if d%4==0 and 0x20030000<=d<=0x20037fdc:',
  '    o=24 if m[d]==0xa94656b9 else 20',
  "    print('INFO',m[d+o]&255,hex(m[d+o+4]&255))",
  ' except Exception:',
  '  pass',
  '_r()',
  'del _r',
  '',
].join('\n');

const TUPLE = /^(FUS|PILE) \((\d+), (\d+), (\d+), (\d+), (\d+)\)\s*$/;
const INFO = /^INFO (\d+) (0x[0-9a-f]+)\s*$/;

function versionDuTuple(ligne) {
  const [, , majeur, mineur, sous] = ligne;
  return { majeur: Number(majeur), mineur: Number(mineur), sous: Number(sous) };
}

// Texte de sortie de COMMANDE_RADIO -> lecture, ou null s'il manque un tuple.
function analyserSortie(sortie) {
  let fus = null;
  let pile = null;
  let secteurs = null;
  let type = null;
  for (const ligne of sortie.split(/\r?\n/)) {
    const tuple = TUPLE.exec(ligne);
    if (tuple) {
      if (tuple[1] === 'FUS') fus = versionDuTuple(tuple);
      else pile = versionDuTuple(tuple);
      continue;
    }
    const info = INFO.exec(ligne);
    // Au-delà de 255 secteurs ou à 0, la valeur n'a pas de sens : ignorée.
    if (info && Number(info[1]) > 0) {
      secteurs = Number(info[1]);
      type = info[2];
    }
  }
  if (!fus || !pile) return null;
  return {
    fus,
    pile: { version: `${pile.majeur}.${pile.mineur}.${pile.sous}`, secteurs, type },
  };
}

// repl : la connexion du paquet (creerRepl), dont on n'utilise que executer.
// Rend { fus: {majeur, mineur, sous}, pile: {version, secteurs, type} }, ou
// null si la carte n'a pas stm.rfcore_fw_version (MicroPython sans radio ou
// trop ancien), si elle refuse, ou si la connexion échoue.
export async function lireRadio(repl) {
  let sortie = '';
  try {
    const { erreur } = await repl.executer(COMMANDE_RADIO, {
      surSortie: (texte) => {
        sortie += texte;
      },
    });
    if (erreur) return null;
  } catch {
    return null;
  }
  return analyserSortie(sortie);
}

// Que faire de cette carte ? epinglee : { version, secteurs } (lirePileEpinglee).
// - 'a-jour' : pile épinglée (secteurs et type inconnus compris) ;
// - 'a-installer' : pile absente, plus ancienne ou de taille différente ;
// - 'fus-ancien' : FUS 0.5, 1.0 ou 1.1 ; 'fus-inconnu' : FUS 2.x ou autre ;
// - 'inconnu' : pas de lecture ni d'épinglage, ou pile plus récente que
//   l'épinglée (rien à proposer).
export function decisionRadio(lecture, epinglee) {
  if (!lecture || !epinglee) return 'inconnu';
  const fus = decisionFus(lecture.fus);
  if (fus === 'ancien') return 'fus-ancien';
  if (fus !== 'ok') return 'fus-inconnu';
  const { version, secteurs } = lecture.pile;
  // Pile en marche : 0.0.0 (rien d'installé) ressemble à une pile absente.
  const nulle = version === '0.0.0';
  const pile = decisionPile(
    {
      version: nulle ? null : version,
      secteurs: secteurs ?? epinglee.secteurs,
    },
    epinglee,
  );
  if (pile === 'a-jour') return 'a-jour';
  if (pile === 'plus-recente') return 'inconnu';
  return 'a-installer';
}
