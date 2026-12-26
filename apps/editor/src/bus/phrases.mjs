// What an I2C exchange or a serial message says, and the list of them as it is shown. An
// exchange is the same, measured on the board or simulated:
//   { bus: 'I2CINT' | 'I2CEXT', origine: 'mesure' | 'simule', coupe, douteux?,
//     debut?, fin? (µs, measured only), pendant?: { ligne, passage },
//     parties: [{ adresse, sens: 'ecriture' | 'lecture', octets, accuses, reperes? }],
//     balayage?: the addresses that answered a scan(), parties then empty }
// accuses[0] (and reperes[0]) is that of the address, accuses[i + 1] that of octets[i].
// A serial message (bus/serie.mjs) has bus 'SERIE' and one part without address nor accuses:
//   { sens: 'ecriture', octets, reperes? }, reperes[i] that of octets[i].
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import { composantA } from './composants.mjs';
import { caracteres, montrer, sansCaractereCoupe } from './serie.mjs';

// Above this, the bytes of a writing are counted, not listed.
const OCTETS_DITS = 8;
// Probes in a row, from which they are a scan.
const SONDES_DU_BALAYAGE = 8;
// Above this, the text of a serial message is shortened.
const CARACTERES_DITS = 40;
// The bytes read for the line of a message in the list, far more than it shows.
const OCTETS_DE_L_EXTRAIT = 200;
const ESPACE = 0x20;

export const hexa = (n, chiffres = 2) =>
  `0x${n.toString(16).toUpperCase().padStart(chiffres, '0')}`;
const dire = (octets) =>
  octets.length > OCTETS_DITS
    ? T.octets(octets.length)
    : octets.map((octet) => hexa(octet)).join(' ');

// The register or command at the head of what is written, when all its bytes are there.
function registreDe(composant, ecrits) {
  const largeur = composant?.adressage === 16 ? 2 : 1;
  if (ecrits.length < largeur) return null;
  const tete = ecrits.slice(0, largeur).reduce((n, octet) => n * 256 + octet, 0);
  const numero = tete & (composant?.masque ?? 0xffff);
  const connu = Object.values(composant?.registres ?? {}).find(([n]) => n === numero);
  return {
    numero: hexa(numero, largeur * 2),
    texte: connu?.[1],
    valeurs: ecrits.slice(largeur),
  };
}

// The chip at an address, if the dictionary names it, and how to say it.
function designer(bus, adresse) {
  const composant = composantA(bus, adresse);
  const numero = hexa(adresse);
  return {
    composant,
    nom: composant?.nom ?? numero,
    qui: composant ? T.puce(composant.article, composant.nom, numero) : T.adresse(numero),
  };
}

// The first thing that went wrong, as far as it was seen.
function problemeDe({ bus, origine, parties }) {
  const acquittees = new Set();
  for (const { adresse, sens, octets, accuses } of parties) {
    const numero = hexa(adresse);
    if (accuses[0] === false) {
      if (acquittees.has(adresse)) {
        return { etat: 'refus', resume: T.nonAcquitte, phrase: T.adresseRefusee(numero) };
      }
      const personne = origine === 'simule' ? T.personneSimule : T.personne;
      return { etat: 'personne', resume: T.sansReponse, phrase: personne(numero) };
    }
    if (accuses[0]) acquittees.add(adresse);
    // In a reading, the board does not acknowledge the last byte: its end.
    if (sens !== 'ecriture') continue;
    const i = octets.findIndex((_, rang) => accuses[rang + 1] === false);
    if (i >= 0) {
      const phrase = T.octetRefuse(hexa(octets[i]), designer(bus, adresse).qui);
      return { etat: 'refus', resume: T.nonAcquitte, phrase };
    }
  }
  return null;
}

// Each part as it was seen, in order, without reading a register in it.
function gestes(bus, parties) {
  return T.enOrdre(
    parties.map(({ adresse, sens, octets }) => {
      const { qui } = designer(bus, adresse);
      if (sens === 'lecture') return T.gesteLit(octets.length, qui);
      return octets.length ? T.gesteEcrit(dire(octets), qui) : T.gesteVerifie(qui);
    }),
  );
}

// A register holds for one address, and is written, in one go, before it is read.
function aUnRegistre(parties) {
  const lecture = parties.findIndex((p) => p.sens === 'lecture');
  return (
    parties.filter((p) => p.sens === 'ecriture').length <= 1 &&
    parties.every((p) => p.adresse === parties[0].adresse) &&
    (lecture < 0 || parties.slice(lecture).every((p) => p.sens === 'lecture'))
  );
}

function phraseDe(qui, composant, { lecture, ecrits, lus }) {
  const commande = composant?.adressage === 'commande';
  const registre = registreDe(composant, ecrits);
  if (lecture) {
    if (!ecrits.length) return T.enOrdre([T.gesteLit(lus.length, qui)]);
    if (!registre || registre.valeurs.length) return T.ecritPuisLit(dire(ecrits), lus.length, qui);
    const lit = commande ? 'litCommande' : 'litRegistre';
    return T[lit](lus.length, qui, registre.numero, registre.texte);
  }
  if (!ecrits.length) return T.enOrdre([T.gesteVerifie(qui)]);
  if (!registre) return T.enOrdre([T.gesteEcrit(dire(ecrits), qui)]);
  const { numero, valeurs } = registre;
  let { texte } = registre;
  if (commande) return T.commande(qui, numero, dire(valeurs), texte);
  if (!valeurs.length) return T.designe(qui, numero, texte);
  // The two low bits of ctrl_meas are the mode of the BME280: forced, so one measure starts.
  if (texte === T.registres.mesures && [1, 2].includes(valeurs[0] & 3)) {
    texte = T.registres.lanceMesure;
  }
  return T.ecritRegistre(dire(valeurs), qui, numero, texte);
}

function resumeDe(composant, { lecture, ecrits, lus }) {
  if (lecture) return T.octets(lus.length);
  const registre = registreDe(composant, ecrits);
  if (registre?.valeurs.length) return T.octets(registre.valeurs.length);
  if (registre) return T.registre(registre.numero);
  return ecrits.length ? T.octets(ecrits.length) : T.presence;
}

// What the bytes before the end of line are: a text, spaces alone, or not a text.
function contenuDe(corps) {
  if (!corps.length) return '';
  if (corps.every((octet) => octet === ESPACE)) return T.serie.espaces(corps.length);
  const lus = caracteres(corps);
  if (lus.some((c) => c.texte === null)) {
    const valeurs = corps.length > OCTETS_DITS ? '' : dire(corps);
    return T.serie.pasUnTexte(corps.length, valeurs);
  }
  // A tab or a return is written as in Python.
  const signes = lus.map(({ texte }) => ('\r\n\t'.includes(texte) ? T.caracteres[texte] : texte));
  const court = montrer(signes.slice(0, CARACTERES_DITS).join(''));
  return T.serie.texte(signes.length > CARACTERES_DITS ? `${court}…` : court);
}

// A simulated message that is cut was too long: it goes on in the next one, which the
// simulator opens with the byte that made the cut (simulateur/journalSerie.mjs).
const continueApres = ({ coupe, origine }) => coupe && origine === 'simule';

// What the line of a serial message in the list says: { texte, note }. Its text, without its
// end of line, the other controls as in Python, the bytes of no text in hexa; shortened by the
// style. note: texte is not of the program, it says that there is no text to show.
export function extrait(message) {
  const { coupe, douteux, parties } = message;
  const [{ octets }] = parties;
  if (douteux) return { texte: '', note: false };
  const suivi = continueApres(message);
  // Where the end of line starts.
  let fin = octets.length;
  if (!suivi && octets[fin - 1] === 0x0a) fin--;
  if (!suivi && octets[fin - 1] === 0x0d) fin--;
  if (!fin) return { texte: coupe ? '' : T.serie.videCourt, note: !coupe };
  if (octets.every((octet, i) => i >= fin || octet === ESPACE)) {
    return { texte: T.serie.espaces(fin), note: true };
  }
  const long = fin > OCTETS_DE_L_EXTRAIT;
  let corps = octets.slice(0, Math.min(fin, OCTETS_DE_L_EXTRAIT));
  if (long || (coupe && !suivi)) corps = sansCaractereCoupe(corps);
  const signes = caracteres(corps).map(({ texte, octets: [premier] }) => {
    if (texte === null) return hexa(premier);
    return '\r\n\t'.includes(texte) ? T.caracteres[texte] : texte;
  });
  return { texte: `${montrer(signes.join(''))}${long ? '…' : ''}`, note: false };
}

function phraseDuMessage(message) {
  const [{ octets }] = message.parties;
  const n = octets.length;
  if (continueApres(message)) return T.serie.suite(n, contenuDe(octets));
  const { coupe } = message;
  let corps = coupe ? sansCaractereCoupe(octets) : octets;
  let fin = '';
  if (corps.at(-1) === 0x0a) {
    const avecRetour = corps.at(-2) === 0x0d;
    fin = avecRetour ? '\r\n' : '\n';
    corps = corps.slice(0, avecRetour ? -2 : -1);
    fin = [...fin].map((signe) => T.caracteres[signe]).join('');
  } else if (coupe && corps.at(-1) === 0x0d) corps = corps.slice(0, -1);
  if (coupe) return n ? T.serie.coupe(n, contenuDe(corps)) : null;
  return corps.length ? T.serie.envoie(n, contenuDe(corps), fin) : T.serie.ligneVide(n, fin);
}

function decrireMessage(message) {
  const { coupe, douteux, parties } = message;
  const acteurs = T.acteurs(T.carte, T.ordinateur);
  if (douteux) return { acteurs, resume: T.douteux, phrase: null, etat: 'douteux' };
  const suivi = continueApres(message);
  const sansFin = coupe && !suivi;
  let resume = T.octets(parties[0].octets.length);
  if (suivi) resume = T.serie.suiteCourte;
  return {
    acteurs,
    resume: sansFin ? T.sansFin : resume,
    etat: sansFin ? 'coupe' : 'normal',
    // Only when read: the list asks for the rest of hundreds of long messages.
    get phrase() {
      return phraseDuMessage(message);
    },
  };
}

// etat: 'normal' | 'personne' | 'refus' | 'coupe' | 'douteux'
export function decrire(echange) {
  const { bus, coupe, douteux, parties, balayage } = echange;
  if (bus === 'SERIE') return decrireMessage(echange);
  if (balayage) {
    const acteurs = T.acteurs(T.carte, T.tousLesAppareils);
    // A doubtful probe: what answered is not sure, nor that nobody else did.
    if (douteux) return { acteurs, resume: T.douteux, phrase: null, etat: 'douteux' };
    return {
      acteurs,
      resume: T.reponses(balayage.length),
      phrase: T.balayage(balayage.map((adresse) => hexa(adresse))),
      etat: 'normal',
    };
  }
  // Without any part, nothing was seen to tell.
  if (!parties.length) {
    const etat = (douteux && 'douteux') || (coupe && 'coupe') || 'normal';
    const resume = { douteux: T.douteux, coupe: T.sansFin, normal: '' }[etat];
    return { acteurs: T.acteurs(T.carte, '?'), resume, phrase: null, etat };
  }
  // A doubtful decoding never gives a sentence, and names nobody: its address may be wrong.
  if (douteux) {
    return { acteurs: T.acteurs(T.carte, '?'), resume: T.douteux, phrase: null, etat: 'douteux' };
  }
  const adresses = [...new Set(parties.map((p) => p.adresse))];
  const appareils = adresses.map((adresse) => designer(bus, adresse));
  const [{ composant, nom, qui }] = appareils;
  const de = (sens) => parties.filter((p) => p.sens === sens);
  const contenu = {
    lecture: de('lecture').length > 0,
    ecrits: de('ecriture').flatMap((p) => p.octets),
    lus: de('lecture').flatMap((p) => p.octets),
  };
  let acteurs = contenu.lecture ? T.acteurs(nom, T.carte) : T.acteurs(T.carte, nom);
  if (adresses.length > 1) {
    acteurs = T.entre(
      T.carte,
      appareils.map((a) => a.nom),
    );
  }
  const dit = (resume, phrase, etat) => ({ acteurs, resume, phrase, etat });

  const probleme = problemeDe(echange);
  if (probleme) return dit(probleme.resume, probleme.phrase, probleme.etat);
  if (coupe) {
    const quis = appareils.map((a) => a.qui);
    return dit(T.sansFin, T.coupe(quis), 'coupe');
  }
  if (!aUnRegistre(parties)) {
    const { lecture, ecrits, lus } = contenu;
    const n = lecture ? lus.length : ecrits.length;
    return dit(n || lecture ? T.octets(n) : T.presence, gestes(bus, parties), 'normal');
  }
  return dit(resumeDe(composant, contenu), phraseDe(qui, composant, contenu), 'normal');
}

// What an exchange does, whatever the values it carries: who, which way, which register.
// A serial message has no register: all of them do the same, whatever their text.
const geste = ({ bus, parties, balayage }) =>
  bus === 'SERIE'
    ? bus
    : JSON.stringify([
        bus,
        Boolean(balayage),
        parties.map(({ adresse, sens, octets }) => [
          adresse,
          sens,
          sens === 'ecriture' ? registreDe(composantA(bus, adresse), octets)?.numero : null,
        ]),
      ]);
export const memeGeste = (a, b) => geste(a) === geste(b);

// An address alone, with its acknowledge: what scan() sends to each one.
const estUneSonde = ({ coupe, douteux, parties }) =>
  !coupe &&
  !douteux &&
  parties.length === 1 &&
  parties[0].sens === 'ecriture' &&
  parties[0].octets.length === 0 &&
  typeof parties[0].accuses?.[0] === 'boolean';

// Where and when an exchange was seen: what a scan keeps.
const cadre = ({ bus, origine, coupe, pendant }) => ({
  bus,
  origine,
  coupe,
  ...(pendant && { pendant }),
});

// A doubtful exchange without a data byte may be a probe, or two of them: it does not cut a scan.
const peutEtreUneSonde = ({ coupe, douteux, parties }) =>
  !coupe && douteux && parties.every(({ octets }) => octets.length === 0);

// The probes in a row that start at i, to higher and higher addresses. Returns where the last
// certain one ends, and whether a doubtful one is among them.
function suiteDeSondes(echanges, i) {
  const memeCadre = JSON.stringify(cadre(echanges[i]));
  let adresse = echanges[i].parties[0].adresse;
  let fin = i + 1;
  let sures = 1;
  let douteux = false;
  let enAttente = false;
  for (let j = i + 1; j < echanges.length; j++) {
    const echange = echanges[j];
    const sure = estUneSonde(echange);
    if (!sure && !peutEtreUneSonde(echange)) break;
    // The address of a doubtful exchange may be any: it takes no part in the order.
    const suivante = sure ? echange.parties[0].adresse : undefined;
    if (JSON.stringify(cadre(echange)) !== memeCadre || suivante <= adresse) break;
    adresse = suivante ?? adresse;
    if (sure) {
      fin = j + 1;
      sures++;
      douteux ||= enAttente;
    } else enAttente = true;
  }
  return { fin, sures, douteux };
}

// A doubtful probe right beside a scan may be one of its addresses.
function toucheUnDoute(echanges, i, fin) {
  const memeCadre = JSON.stringify(cadre(echanges[i]));
  return [echanges[i - 1], echanges[fin]].some(
    (voisin) => voisin && peutEtreUneSonde(voisin) && JSON.stringify(cadre(voisin)) === memeCadre,
  );
}

// The signatures of the messages already seen: they are long to write, and no message changes
// once given (the line that is not ended comes as a new one with each batch).
const signatures = new WeakMap();

// The same exchange, whenever it was: everything but its times.
function signature(echange) {
  if (echange.bus !== 'SERIE') return ecrireSignature(echange);
  if (!signatures.has(echange)) signatures.set(echange, ecrireSignature(echange));
  return signatures.get(echange);
}

const ecrireSignature = (echange) =>
  JSON.stringify([
    cadre(echange),
    Boolean(echange.douteux),
    echange.balayage,
    echange.parties.map(({ adresse, sens, octets, accuses }) => [adresse, sens, octets, accuses]),
  ]);

// The list as it is shown: a scan in one line, then the same exchanges one after the other in one.
// rang: that of the first one among the exchanges given, from 1.
export function regrouper(echanges) {
  const lignes = [];
  let precedente;
  for (let i = 0; i < echanges.length;) {
    let echange = echanges[i];
    let suivant = i + 1;
    if (estUneSonde(echange)) {
      const { fin, sures, douteux } = suiteDeSondes(echanges, i);
      if (sures >= SONDES_DU_BALAYAGE) {
        const balayage = echanges
          .slice(i, fin)
          .filter((e) => estUneSonde(e) && e.parties[0].accuses[0])
          .map(({ parties }) => parties[0].adresse);
        const doute = douteux || toucheUnDoute(echanges, i, fin);
        echange = { ...cadre(echange), parties: [], balayage, ...(doute && { douteux: true }) };
        suivant = fin;
      }
    }
    const sienne = signature(echange);
    if (sienne === precedente) lignes.at(-1).fois++;
    else lignes.push({ echange, fois: 1, rang: i + 1 });
    precedente = sienne;
    i = suivant;
  }
  return lignes;
}
