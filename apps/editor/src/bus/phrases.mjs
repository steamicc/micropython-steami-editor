// What an exchange or a serial message says, and the list of them as it is shown. An
// exchange is the same, measured on the board or simulated:
//   { bus: 'I2CINT' | 'I2CEXT', origine: 'mesure' | 'simule', coupe, douteux?,
//     debut?, fin? (µs, measured only), pendant?: { ligne, passage },
//     parties: [{ adresse, sens: 'ecriture' | 'lecture', octets, accuses, reperes? }],
//     balayage?: the addresses that answered a scan(), parties then empty }
// accuses[0] (and reperes[0]) is that of the address, accuses[i + 1] that of octets[i].
// A serial message (bus/serie.mjs) has bus 'SERIE' and one part without address nor accuses:
//   { sens: 'ecriture', octets, reperes? }, reperes[i] that of octets[i].
// A Jacdac exchange (bus/jacdac.mjs) has bus 'JACDAC', a genre, the classe of its service, and
// one part for each frame, with all its bytes; paquet, when it is there, is the rank of the packet
// it is about.
// An SPI exchange (bus/spi.mjs) has bus 'SPIEXT', selection, raison when doubtful, and one part:
//   { sens: 'double', envoyes, recus, reperes? }, a byte each way at the same time.
// In the simulator, the page adds ouvertApres to an item that is still open, which comes after those
// that have ended: how many they are.
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import { composantA } from './composants.mjs';
import { moduleDe, paquets } from './jacdac.mjs';
import { caracteres, montrer, sansCaractereCoupe } from './serie.mjs';
import {
  serviceDe,
  texteDeLaCommande,
  valeurDe,
  valeurDeLEvenement,
} from '@steamicc/board-connection/jacdac-services';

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
export const dire = (octets) =>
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

// One byte written alone to a chip that is not in the dictionary: a register to read later, a
// command, or a value. Nothing tells.
const octetInconnu = (composant, { valeurs }) => !composant && !valeurs.length;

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
  if (!registre || octetInconnu(composant, registre)) {
    return T.enOrdre([T.gesteEcrit(dire(ecrits), qui)]);
  }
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
  if (registre && !octetInconnu(composant, registre)) return T.registre(registre.numero);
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

// Whether an item still goes on: another object then takes its place.
export const enCours = ({ ouvertApres }) => ouvertApres !== undefined;

// What an open item has become in a later list: { numero, echange } of the first one of its bus after
// those that had ended before it, itself or its end. null when that one may be forgotten: only one
// that is open and does the same thing is then taken for it.
export function suiteDe(ouvert, { liste, oublies }) {
  const debut = ouvert.ouvertApres - oublies;
  const rang = liste.findIndex((e, i) => i >= debut && e.bus === ouvert.bus);
  const echange = liste[rang];
  if (!echange) return null;
  if (debut < 0 && !(enCours(echange) && memeGeste(echange, ouvert))) return null;
  return { numero: oublies + rang + 1, echange };
}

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

// Of one way of an SPI exchange. A run of 0x00 or 0xFF is often what is sent to read.
const estUniforme = (octets) =>
  octets.length > 1 && (octets[0] === 0x00 || octets[0] === 0xff) && new Set(octets).size === 1;
const contenuSpi = (octets) =>
  estUniforme(octets) ? T.spi.tousA(hexa(octets[0])) : contenuDe(octets);
// As for a serial message, without the character that the cut left unfinished, but only when
// what is left is a text: in binary data, such a last byte is a byte like the others.
const contenuCoupe = (octets) => {
  if (estUniforme(octets)) return contenuSpi(octets);
  const entiers = sansCaractereCoupe(octets);
  const texte = entiers.length && caracteres(entiers).every((c) => c.texte !== null);
  return contenuSpi(texte ? entiers : octets);
};

// longue, tenue: of the simulator, whose journal (simulateur/journalSpi.mjs) cuts a long exchange
// (suite), and shows the one of a selection that is not released, both as cut. It also tells an
// exchange without the wire (sansFil) and what follows a cut one (reprise).
function phraseSpi({ parties: [{ envoyes, recus }], origine, sansFil }, cut) {
  const n = envoyes.length;
  if (cut) {
    return n ? T.spi.coupe(n, contenuCoupe(envoyes), contenuCoupe(recus)) : T.spi.coupeSansOctet;
  }
  if (!n) return null;
  const memes = envoyes.every((octet, i) => octet === recus[i]);
  let recu;
  // No module is simulated: what comes back is from the wire, or nothing.
  if (origine === 'simule') {
    recu = memes && !sansFil ? T.spi.memes(n) : T.spi.recoit(n, contenuSpi(recus));
    if (sansFil) recu += ` ${T.spi.sansFil}`;
  }
  // Before the comparison: a reading that gets back what it sends is no wire.
  else if (estUniforme(recus)) recu = T.spi.muet(n, hexa(recus[0]));
  // A single 0x00 or 0xFF is what nothing gives: no wire is told from it.
  else if (memes && (n > 1 || ![0x00, 0xff].includes(recus[0]))) recu = T.spi.memes(n);
  else recu = T.spi.recoit(n, contenuSpi(recus));
  return `${T.spi.envoie(n, contenuSpi(envoyes))} ${recu}`;
}

function decrireSpi(echange, fini) {
  const { coupe, douteux, raison, selection, parties, origine, suite, reprise } = echange;
  const acteurs = T.entre(T.carte, [T.spi.module]);
  // The sentence of a doubtful one says why it is, nothing of its bytes.
  if (douteux) {
    return { acteurs, resume: T.douteux, phrase: T.spi.raisons[raison] ?? null, etat: 'douteux' };
  }
  const n = parties[0].envoyes.length;
  const simule = origine === 'simule';
  // In the simulator, nothing is lost: what is cut goes on, or is not over.
  const longue = simule && suite;
  const tenue = simule && coupe && !suite;
  const perdue = coupe && !simule;
  let resume = n ? T.spi.resume(n) : T.aucunOctet;
  if (longue) resume = T.spi.suiteCourte(n);
  else if (tenue) resume = T.spi.tenueCourte(n);
  else if (perdue) resume = T.sansFin;
  return {
    acteurs,
    resume,
    etat: perdue ? 'coupe' : 'normal',
    // Only when read, as for a serial message.
    get phrase() {
      let phrase = phraseSpi(echange, perdue);
      if (phrase && selection === false) {
        phrase += ` ${simule ? T.spi.nonSelectionne : T.spi.sansSelection}`;
      }
      if (longue) phrase += ` ${T.spi.suite}`;
      else if (tenue) phrase += ` ${fini ? T.spi.restee : T.spi.tenue}`;
      if (phrase && reprise) phrase = `${T.spi.reprise} ${phrase}`;
      return phrase;
    },
  };
}

// The flags of a Jacdac frame.
const ACCUSE_DEMANDE = 0x02;
const A_UNE_CLASSE = 0x04;
const CLASSE_CONTROLE = 0;

// A module says its service, but for the control one, which all of them have.
function designerModule(classe, id) {
  const court = id.slice(0, 4);
  const service = classe === CLASSE_CONTROLE ? null : serviceDe(classe);
  return {
    nom: service ? `${service.nom} ${court}` : T.jacdac.module(court),
    qui: service
      ? T.jacdac.service(service.article, service.nom, court)
      : `le ${T.jacdac.module(court)}`,
    // Without its identifier.
    sujet: service ? `${service.article}${service.nom}` : `le ${T.jacdac.module(court)}`,
  };
}

// A value in a sentence: a word is quoted, bytes without any meaning are listed or counted.
const valeurDite = (valeur, octets) => {
  if (!valeur) return dire(octets) || T.octets(0);
  return valeur.mot ? T.jacdac.mot(valeur.texte) : valeur.texte;
};

// The value of a packet of an exchange, when it is one of the register asked or written.
export function valeurDuPaquet({ genre, classe, parties }, { index, commande, charge }) {
  if (genre !== 'lecture' && genre !== 'ecriture') return null;
  const [demande] = paquets(parties[0].octets);
  if (index !== demande.index || commande !== demande.commande) return null;
  return valeurDe(classe, commande & 0x0fff, charge);
}

function decrireFond({ classe, paquet: rang = 0, parties: [{ adresse, octets }] }) {
  const J = T.jacdac;
  const paquet = paquets(octets)[rang];
  if (octets[3] & A_UNE_CLASSE) {
    const appel = classe === CLASSE_CONTROLE && paquet?.commande === 0;
    const nom = serviceDe(classe)?.nom ?? hexa(classe, 8);
    return {
      acteurs: T.acteurs('?', J.tous),
      resume: J.diffusion,
      phrase: appel ? J.appel : J.message(nom, paquet ? hexa(paquet.commande) : ''),
    };
  }
  const { nom, qui } = designerModule(classe, adresse);
  if (paquet?.index === 0 && paquet.commande === 0) {
    const { charge } = paquet;
    const services = [];
    for (let i = 4; i + 4 <= charge.length; i += 4) {
      const sienne = [3, 2, 1, 0].reduce((n, k) => n * 256 + charge[i + k], 0);
      services.push(serviceDe(sienne)?.nom ?? hexa(sienne, 8));
    }
    return {
      acteurs: T.acteurs(nom, J.tous),
      resume: J.annonce,
      phrase: services.length ? J.presence(qui, services) : J.presenceSansService,
    };
  }
  return { acteurs: T.acteurs(nom, T.carte), resume: J.isolee, phrase: J.sansDemande(qui) };
}

function decrireJacdac(echange) {
  const { genre, classe, paquet: rang = 0, coupe, douteux, origine, parties } = echange;
  const J = T.jacdac;
  if (coupe || douteux) {
    const [resume, etat] = coupe ? [T.sansFin, 'coupe'] : [T.douteux, 'douteux'];
    return { acteurs: T.acteurs('?', '?'), resume, phrase: null, etat };
  }
  if (genre === 'fond') return { ...decrireFond(echange), etat: 'normal' };

  const { octets } = parties[0];
  const service = serviceDe(classe);
  const { nom, qui, sujet } = designerModule(classe, moduleDe(octets));
  const envoyes = paquets(octets);
  const { index, commande, charge } = envoyes[rang];
  // A number means nothing without the service that it is of.
  const du = (quoi) => (service ? quoi : J.duService(quoi, index));

  if (genre === 'evenement') {
    const code = commande & 0xff;
    const texte = service?.evenements[code]?.texte ?? du(J.evenement(hexa(code)));
    const valeur = valeurDeLEvenement(classe, code, charge);
    return {
      acteurs: T.acteurs(nom, T.carte),
      resume: valeur?.texte ?? texte,
      phrase: J.annonceDe(sujet, texte, valeur && valeurDite(valeur)),
      etat: 'normal',
    };
  }

  const numero = commande & 0x0fff;
  const registre = service?.registres[numero];
  const registreDit = registre?.texte ?? du(J.registre(hexa(numero)));
  const reponse = parties[1] && paquets(parties[1].octets);

  if (genre === 'lecture') {
    const acteurs = T.acteurs(nom, T.carte);
    const demande = J.demande(qui, registreDit);
    if (!reponse) {
      const suite = origine === 'simule' ? J.pasDeReponse : J.reponseNonVue;
      return { acteurs, resume: T.sansReponse, phrase: `${demande} ${suite}`, etat: 'personne' };
    }
    // The frame may have several reports of the register: the program gets the last one.
    const rapports = reponse.filter((p) => p.index === index && p.commande === commande);
    const paquet = rapports.at(-1);
    const valeur = valeurDuPaquet(echange, paquet);
    const dites = rapports.map((p) => valeurDite(valeurDuPaquet(echange, p), p.charge));
    const phrases = [demande, J.repond(dites.filter((dite, i) => dite !== dites[i - 1]))];
    if (valeur && registre.note) phrases.push(registre.note);
    return {
      acteurs,
      resume: valeur?.texte ?? T.octets(paquet.charge.length),
      phrase: phrases.join(' '),
      etat: 'normal',
    };
  }

  let resume;
  let phrase;
  if (envoyes.length > 1) {
    resume = J.paquets(envoyes.length);
    phrase = J.envoiePaquets(qui, resume);
  } else if (genre === 'ecriture') {
    const valeur = valeurDuPaquet(echange, { index, commande, charge });
    resume = valeur?.texte ?? T.octets(charge.length);
    phrase = J.regle(qui, registreDit, valeurDite(valeur, charge));
  } else {
    resume = texteDeLaCommande(classe, commande, charge) ?? du(J.commande(hexa(commande)));
    const valeurs = texteDeLaCommande(classe, commande, charge) ? '' : dire(charge);
    phrase = J.envoieCommande(qui, resume, valeurs);
  }
  const acteurs = T.acteurs(T.carte, nom);
  if (reponse) return { acteurs, resume, phrase: `${phrase} ${J.accuse}`, etat: 'normal' };
  if (!(octets[3] & ACCUSE_DEMANDE)) return { acteurs, resume, phrase, etat: 'normal' };
  const suite = origine === 'simule' ? J.pasDAccuse : J.accuseNonVu;
  return { acteurs, resume: J.sansAccuse, phrase: `${phrase} ${suite}`, etat: 'personne' };
}

// etat: 'normal' | 'personne' | 'refus' | 'coupe' | 'douteux'
// fini: the program that made it is over (only a held SPI exchange is told otherwise).
export function decrire(echange, { fini = false } = {}) {
  const { bus, coupe, douteux, parties, balayage } = echange;
  if (bus === 'SERIE') return decrireMessage(echange);
  if (bus === 'JACDAC') return decrireJacdac(echange);
  if (bus === 'SPIEXT') return decrireSpi(echange, fini);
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

// Of a Jacdac exchange: its module, and the command of its first frame; of an event, its packet
// alone, without its counter. A wrong or cut one does nothing that is known.
function gesteJacdac({ bus, genre, paquet = 0, coupe, douteux, parties: [{ adresse, octets }] }) {
  if (coupe || douteux) return JSON.stringify([bus, null]);
  const liste = paquets(octets);
  const demandes =
    genre === 'evenement'
      ? [[liste[paquet].index, liste[paquet].commande & 0x80ff]]
      : liste.map(({ index, commande }) => [index, commande]);
  return JSON.stringify([bus, genre, adresse, demandes]);
}

// What an exchange does, whatever the values it carries: who, which way, which register.
// A serial message has no register: all of them do the same, whatever their text. Nor has an SPI
// exchange, whose module is not named.
function geste(echange) {
  const { bus, parties, balayage } = echange;
  if (bus === 'SERIE' || bus === 'SPIEXT') return bus;
  if (bus === 'JACDAC') return gesteJacdac(echange);
  return JSON.stringify([
    bus,
    Boolean(balayage),
    parties.map(({ adresse, sens, octets }) => [
      adresse,
      sens,
      sens === 'ecriture' ? registreDe(composantA(bus, adresse), octets)?.numero : null,
    ]),
  ]);
}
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
  !coupe && douteux && parties.every(({ octets }) => octets?.length === 0);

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

// The signatures of the messages and Jacdac exchanges already seen: they are long to write, and
// none changes once given (the line that is not ended comes as a new one with each batch).
const signatures = new WeakMap();

// The same exchange, whenever it was: everything but its times.
function signature(echange) {
  if (echange.bus !== 'SERIE' && echange.bus !== 'JACDAC') return ecrireSignature(echange);
  if (!signatures.has(echange)) signatures.set(echange, ecrireSignature(echange));
  return signatures.get(echange);
}

const ecrireSignature = (echange) =>
  JSON.stringify([
    cadre(echange),
    Boolean(echange.douteux),
    echange.balayage,
    echange.classe,
    echange.paquet,
    echange.selection,
    echange.suite,
    echange.reprise,
    echange.sansFil,
    echange.raison,
    echange.parties.map(({ adresse, sens, octets, accuses, envoyes, recus }) => [
      adresse,
      sens,
      octets,
      accuses,
      envoyes,
      recus,
    ]),
  ]);

// The list as it is shown: a scan in one line, then the same exchanges one after the other in one.
// rang: that of the first one among the exchanges given, from 1. echange: the open one, if it is
// among them.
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
    if (sienne === precedente) {
      lignes.at(-1).fois++;
      if (enCours(echange)) lignes.at(-1).echange = echange;
    } else lignes.push({ echange, fois: 1, rang: i + 1 });
    precedente = sienne;
    i = suivant;
  }
  return lignes;
}
