// Décodeur des messages radio du kit cybersécurité (format radio_msg de steami).
//
// Chaque message circule en trames BLE de donnée fabricant (AD type 0xFF) sans
// identifiant de société Bluetooth SIG. Les octets de la donnée fabricant sont :
//   [0]     0x03 (marqueur radio_msg)
//   [1]     groupe (0..255)
//   [2..3]  expéditeur (uint16 petit-boutiste -> STeaMi-XXXX)
//   [4]     numéro de message (0..255)
//   [5]     (index << 4) | total  (total 1..15, index 0..total-1)
//   [6]     genre : 0 chaîne, 1 entier, 2 flottant, 3 texte nommé
//   [7..28] morceau du corps (22 octets au plus ; corps de 128 octets au plus)
//
// Ce module ne dépend d'aucune API de navigateur autre que TextDecoder et
// DataView, afin de tourner à l'identique sous Node (node --test) et dans Chrome.

export const MARQUEUR = 0x03;
export const ENTETE = 7;
export const MORCEAU_MAX = 22;
export const TRAME_MAX = ENTETE + MORCEAU_MAX; // 29 octets
export const CORPS_MAX = 128;

export const GENRE_CHAINE = 0;
export const GENRE_ENTIER = 1;
export const GENRE_FLOTTANT = 2;
export const GENRE_TEXTE = 3;

export const DELAI_DEDOUBLONNAGE_MS = 10000;
export const DELAI_INCOMPLET_MS = 5000;

export const LIBELLES_GENRE = Object.freeze({
  [GENRE_CHAINE]: 'texte',
  [GENRE_ENTIER]: 'entier',
  [GENRE_FLOTTANT]: 'flottant',
  [GENRE_TEXTE]: 'texte nommé',
});

const decodeurUtf8 = new TextDecoder('utf-8', { fatal: true });

export function formaterExpediteur(expediteurId) {
  return (expediteurId & 0xffff).toString(16).toUpperCase().padStart(4, '0');
}

export function nomRadioExpediteur(expediteurId) {
  return `STeaMi-${formaterExpediteur(expediteurId)}`;
}

export function octetsVersHex(octets, separateur = '') {
  return Array.from(octets, (b) => b.toString(16).toUpperCase().padStart(2, '0')).join(separateur);
}

export function hexVersOctets(hex) {
  if (typeof hex !== 'string') return null;
  const propre = hex.replace(/\s+/g, '');
  if (propre.length === 0 || propre.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(propre)) {
    return null;
  }
  const out = new Uint8Array(propre.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(propre.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/**
 * Reconstitue les octets bruts d'une trame du kit à partir d'une entrée
 * `manufacturerData` de Web Bluetooth (`companyId`, `DataView` ou `Uint8Array`).
 * Dans Web Bluetooth, les deux premiers octets de la donnée fabricant deviennent
 * l'identifiant de fabricant en petit-boutiste : `0x03 | (groupe << 8)`.
 */
export function trameDepuisWebBluetooth(identifiantFabricant, donnees) {
  if (
    typeof identifiantFabricant !== 'number' ||
    !Number.isInteger(identifiantFabricant) ||
    identifiantFabricant < 0 ||
    identifiantFabricant > 0xffff
  ) {
    return null;
  }
  if ((identifiantFabricant & 0xff) !== MARQUEUR) {
    return null;
  }
  let suite;
  if (donnees instanceof Uint8Array) {
    suite = donnees;
  } else if (ArrayBuffer.isView(donnees)) {
    suite = new Uint8Array(donnees.buffer, donnees.byteOffset, donnees.byteLength);
  } else if (donnees instanceof ArrayBuffer) {
    suite = new Uint8Array(donnees);
  } else {
    return null;
  }
  const octets = new Uint8Array(2 + suite.length);
  octets[0] = identifiantFabricant & 0xff;
  octets[1] = (identifiantFabricant >> 8) & 0xff;
  octets.set(suite, 2);
  if (octets.length < ENTETE || octets.length > TRAME_MAX) {
    return null;
  }
  return octets;
}

/**
 * Analyse une ligne reçue sur la liaison série d'une carte sonde.
 * Formats reconnus :
 *   - `ECOUTEUR READY <nom>` (ex. `ECOUTEUR READY STeaMi-2C72`)
 *   - `ECOUTEUR OLD_FIRMWARE`
 *   - `ECOUTEUR NO_RADIO`
 *   - `F <hex> <rssi>` (ex. `F 0300AE4C0701006869 -54`)
 */
export function parserLigneSonde(ligne) {
  if (typeof ligne !== 'string') return null;
  const propre = ligne.trim();
  if (!propre) return null;
  if (propre === 'ECOUTEUR OLD_FIRMWARE') {
    return { type: 'firmware_ancien' };
  }
  if (propre === 'ECOUTEUR NO_RADIO') {
    return { type: 'sans_radio' };
  }
  if (propre.startsWith('ECOUTEUR READY ')) {
    const nom = propre.slice('ECOUTEUR READY '.length).trim();
    return nom ? { type: 'prete', nom } : null;
  }
  if (propre.startsWith('F ')) {
    const parties = propre.split(/\s+/);
    if (parties.length !== 3) return null;
    const octets = hexVersOctets(parties[1]);
    if (!octets || octets.length < ENTETE || octets.length > TRAME_MAX || octets[0] !== MARQUEUR) {
      return null;
    }
    if (!/^-?\d+$/.test(parties[2])) return null;
    const rssi = Number(parties[2]);
    if (!Number.isInteger(rssi) || rssi < -128 || rssi > 20) return null;
    return { type: 'trame', octets, rssi };
  }
  return null;
}

/**
 * Découpe l'en-tête et le morceau d'une trame brute du kit.
 * Retourne `null` si la trame n'est pas conforme au format radio_msg.
 */
export function analyserTrame(octets) {
  const bytes = octets instanceof Uint8Array ? octets : Uint8Array.from(octets ?? []);
  if (bytes.length < ENTETE || bytes.length > TRAME_MAX || bytes[0] !== MARQUEUR) {
    return null;
  }
  const groupe = bytes[1];
  const expediteurId = bytes[2] | (bytes[3] << 8);
  const numero = bytes[4];
  const total = bytes[5] & 0x0f;
  const index = bytes[5] >> 4;
  const genre = bytes[6];
  if (total === 0 || index >= total || genre > GENRE_TEXTE) {
    return null;
  }
  const morceau = bytes.slice(ENTETE);
  return {
    marqueur: bytes[0],
    groupe,
    expediteurId,
    expediteur: formaterExpediteur(expediteurId),
    nomRadio: nomRadioExpediteur(expediteurId),
    numero,
    index,
    total,
    genre,
    morceau,
    octets: bytes.slice(),
  };
}

/**
 * Décode le corps complet d'un message (équivalent de `parse_body` de steami.radio_msg).
 * Retourne `{ nom, valeur, texteValeur }` ou `null` si le corps est malformé.
 */
export function decoderCorps(genre, corps) {
  if (!Number.isInteger(genre) || genre < GENRE_CHAINE || genre > GENRE_TEXTE) {
    return null;
  }
  const bytes = corps instanceof Uint8Array ? corps : Uint8Array.from(corps ?? []);
  if (bytes.length > CORPS_MAX) {
    return null;
  }
  try {
    if (genre === GENRE_CHAINE) {
      const texte = decodeurUtf8.decode(bytes);
      return { nom: null, valeur: texte, texteValeur: texte };
    }
    const sep = bytes.indexOf(0);
    if (sep === -1) {
      return null;
    }
    const nom = decodeurUtf8.decode(bytes.subarray(0, sep));
    const texte = decodeurUtf8.decode(bytes.subarray(sep + 1));
    if (genre === GENRE_ENTIER) {
      if (!/^[+-]?\d+$/.test(texte)) {
        return null;
      }
      const n = Number(texte);
      if (!Number.isSafeInteger(n)) {
        return null;
      }
      return { nom, valeur: n, texteValeur: texte };
    }
    if (genre === GENRE_FLOTTANT) {
      if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(texte)) {
        return null;
      }
      const x = Number(texte);
      if (!Number.isFinite(x)) {
        return null;
      }
      return { nom, valeur: x, texteValeur: texte };
    }
    return { nom, valeur: texte, texteValeur: texte };
  } catch {
    return null;
  }
}

export function formaterContenu(message) {
  if (!message || !message.complet || !message.corpsValide) return '';
  if (message.genre === GENRE_CHAINE) {
    return String(message.texteValeur ?? message.valeur ?? '');
  }
  return `${message.nom} = ${message.texteValeur ?? message.valeur}`;
}

/**
 * Découpe une trame brute en champs lisibles pour l'affichage détaillé.
 */
export function decrireChampsTrame(octets) {
  const t = analyserTrame(octets);
  if (!t) return null;
  return {
    hex: octetsVersHex(t.octets, ' '),
    marqueurHex: octetsVersHex(t.octets.subarray(0, 1)),
    groupe: t.groupe,
    groupeHex: octetsVersHex(t.octets.subarray(1, 2)),
    expediteur: t.nomRadio,
    expediteurHex: octetsVersHex(t.octets.subarray(2, 4), ' '),
    numero: t.numero,
    numeroHex: octetsVersHex(t.octets.subarray(4, 5)),
    index: t.index,
    total: t.total,
    decoupageHex: octetsVersHex(t.octets.subarray(5, 6)),
    genre: t.genre,
    libelleGenre: LIBELLES_GENRE[t.genre],
    genreHex: octetsVersHex(t.octets.subarray(6, 7)),
    morceauHex: octetsVersHex(t.morceau, ' '),
  };
}

function concatener(morceaux) {
  let longueur = 0;
  for (const m of morceaux) longueur += m.length;
  const out = new Uint8Array(longueur);
  let pos = 0;
  for (const m of morceaux) {
    out.set(m, pos);
    pos += m.length;
  }
  return out;
}

/**
 * Réassemble les trames du kit en messages complets (ou incomplets après expiration),
 * quelle que soit la source (Web Bluetooth ou carte sonde USB).
 *
 * Dédoublonnage par couple `(expéditeur, numéro)` pendant `maxAgeMs` (10 s par défaut,
 * comme `steami.radio_msg.Reassembler`).
 */
export class Reassembleur {
  constructor({ maxAgeMs = DELAI_DEDOUBLONNAGE_MS, delaiIncompletMs = DELAI_INCOMPLET_MS } = {}) {
    this._maxAgeMs = maxAgeMs;
    this._delaiIncompletMs = delaiIncompletMs;
    this._ouverts = new Map();
    this._termines = new Map();
  }

  _oublierTermines(maintenantMs) {
    for (const [cle, instant] of this._termines.entries()) {
      if (maintenantMs - instant > this._maxAgeMs) {
        this._termines.delete(cle);
      }
    }
  }

  /**
   * Ajoute une trame brute. Retourne le message complet dès que toutes ses trames
   * sont reçues, ou `null` sinon (trame ignorée, doublon, ou message encore incomplet).
   */
  ajouter(octets, { rssi = null, maintenantMs = Date.now() } = {}) {
    this._oublierTermines(maintenantMs);
    const trame = analyserTrame(octets);
    if (!trame) {
      return null;
    }
    const cle = `${trame.expediteurId}:${trame.numero}`;
    if (this._termines.has(cle)) {
      return null;
    }
    let ouvert = this._ouverts.get(cle);
    if (!ouvert) {
      ouvert = {
        debutMs: maintenantMs,
        groupe: trame.groupe,
        expediteurId: trame.expediteurId,
        expediteur: trame.expediteur,
        nomRadio: trame.nomRadio,
        numero: trame.numero,
        genre: trame.genre,
        total: trame.total,
        morceaux: new Array(trame.total).fill(null),
        trames: new Array(trame.total).fill(null),
        recues: 0,
      };
      this._ouverts.set(cle, ouvert);
    } else if (
      ouvert.groupe !== trame.groupe ||
      ouvert.genre !== trame.genre ||
      ouvert.total !== trame.total
    ) {
      return null;
    }

    if (ouvert.morceaux[trame.index] !== null) {
      return null;
    }

    ouvert.morceaux[trame.index] = trame.morceau;
    ouvert.trames[trame.index] = {
      index: trame.index,
      total: trame.total,
      octets: trame.octets,
      rssi,
      recueA: maintenantMs,
    };
    ouvert.recues += 1;

    if (ouvert.recues < ouvert.total) {
      return null;
    }

    this._ouverts.delete(cle);
    this._termines.set(cle, maintenantMs);
    const corps = concatener(ouvert.morceaux);
    const decode = decoderCorps(ouvert.genre, corps);
    return {
      complet: true,
      groupe: ouvert.groupe,
      expediteurId: ouvert.expediteurId,
      expediteur: ouvert.expediteur,
      nomRadio: ouvert.nomRadio,
      numero: ouvert.numero,
      genre: ouvert.genre,
      nom: decode ? decode.nom : null,
      valeur: decode ? decode.valeur : null,
      texteValeur: decode ? decode.texteValeur : null,
      corpsValide: decode !== null,
      corps,
      trames: ouvert.trames,
      recuA: maintenantMs,
    };
  }

  /**
   * Déclare incomplets les messages ouverts depuis plus de `delaiIncompletMs`
   * et retourne la liste des messages incomplets correspondants.
   */
  expirer(maintenantMs = Date.now()) {
    this._oublierTermines(maintenantMs);
    const incomplets = [];
    for (const [cle, ouvert] of this._ouverts.entries()) {
      if (maintenantMs - ouvert.debutMs >= this._delaiIncompletMs) {
        this._ouverts.delete(cle);
        // Évite qu'une répétition tardive ne crée un second message incomplet.
        this._termines.set(cle, maintenantMs);
        const tramesPresentes = ouvert.trames.filter(Boolean);
        incomplets.push({
          complet: false,
          groupe: ouvert.groupe,
          expediteurId: ouvert.expediteurId,
          expediteur: ouvert.expediteur,
          nomRadio: ouvert.nomRadio,
          numero: ouvert.numero,
          genre: ouvert.genre,
          nom: null,
          valeur: null,
          texteValeur: null,
          corpsValide: false,
          corps: null,
          total: ouvert.total,
          recues: ouvert.recues,
          trames: tramesPresentes,
          recuA: maintenantMs,
        });
      }
    }
    return incomplets;
  }

  vider() {
    this._ouverts.clear();
    this._termines.clear();
  }
}
