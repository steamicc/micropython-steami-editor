// The cause of a syntax error. MicroPython only gives a line, sometimes far from the
// cause: the rules below look for it around that line. Pure.
import { estDansLeSens } from './compilation.mjs';
import { fermetures, lire, margeDe } from './lecture.mjs';

const COURBE = /[“”„‟‘’‚‛]/;
const ENTETES = /^(if|elif|else|for|while|with|try|except|finally|def|class)$/;
const CONDITIONS = /^(if|elif|while)$/;
const MOTS_CLES =
  /^(and|as|assert|async|await|break|class|continue|def|del|elif|else|except|finally|for|from|global|if|import|in|is|lambda|nonlocal|not|or|pass|raise|return|try|while|with|yield)$/i;

// What an else, or an except, may follow. When one is there, the word is not alone: it is
// refused for another reason (a second else, ...).
const CHAINES = {
  else: /^(if|elif|else|for|while|try|except|finally)$/,
  elif: /^(if|elif|else)$/,
  except: /^(try|except|else|finally)$/,
  finally: /^(try|except|else|finally)$/,
};

// --- The rule of proof ---

// A copy of the text with these changes, [{ de, a, par }]. ligneDe gives the line of the
// text for a line of the copy: a repair may add lines.
function reparerCopie(texte, changements) {
  const tries = [...changements].sort((x, y) => x.de - y.de);
  const ajouts = [];
  let copie = '';
  let fait = 0;
  for (const { de, a, par } of tries) {
    copie += texte.slice(fait, de) + par;
    fait = a;
    const lignes = par.split('\n').length - 1;
    if (lignes) ajouts.push({ fin: copie.split('\n').length, lignes });
  }
  const ligneDe = (ligne) => {
    let n = ligne;
    for (const { fin, lignes } of ajouts) if (ligne >= fin) n -= lignes;
    return n;
  };
  return { texte: copie + texte.slice(fait), ligneDe };
}

// Whether these changes, for a mistake at this line, make MicroPython go further than
// avant, its refusal of the text.
function faitAvancer(texte, changements, { ligne, avant, compiler }) {
  const copie = reparerCopie(texte, changements);
  const apres = compiler(copie.texte);
  if (!apres || estDansLeSens(apres)) return true;
  const suivante = copie.ligneDe(apres.ligne);
  return suivante > ligne && suivante !== avant.ligne;
}

// --- The rules ---
//
// Each one gives its hypotheses: { cause, detail, de, a, essais }, with essais the
// repairs to try, each a list of changes, and maybe ligneAPasser, the line that MicroPython
// must go past when the one of the cause proves too little. lu: see contexte().

const ajout = (position, par) => ({ de: position, a: position, par });

// The word that says what an instruction is, the one after async.
function motDe(instruction) {
  const [premier, second] = instruction?.jetons ?? [];
  const jeton = premier?.texte === 'async' && second ? second : premier;
  return jeton?.sorte === 'mot' ? jeton.texte : '';
}

const dansInstruction = ({ de }, { jetons }) => de >= jetons[0].de && de <= jetons.at(-1).de;

const estEntete = (instruction) => ENTETES.test(motDe(instruction));

// The tokens of an instruction that are in none of its brackets.
const dehors = ({ jetons }) => jetons.filter((j) => !j.dans || j.dans.de < jetons[0].de);

// The colon at the end of a header, before its block.
function deuxPointsFinal(instruction) {
  if (!estEntete(instruction)) return null;
  const dernier = instruction.jetons.at(-1);
  return dernier.texte === ':' && dehors(instruction).includes(dernier) ? dernier : null;
}

const estNom = ({ sorte, texte }) =>
  sorte === 'mot' && /^[\p{L}_][\p{L}\w]*$/u.test(texte) && !MOTS_CLES.test(texte);
const estValeur = (j) => estNom(j) || j.sorte === 'nombre' || j.sorte === 'texte';
const finitUneValeur = (j) => estValeur(j) || /^[)\]}]$/.test(j.texte);

// Whether this bracket is the one of a call, f(, or of an index, t[.
function suitUneValeur(signe, jetons) {
  const avant = jetons[jetons.indexOf(signe) - 1];
  return !!avant && finitUneValeur(avant);
}

const finDeLigne = (texte, position) => {
  const fin = texte.indexOf('\n', position);
  return fin < 0 ? texte.length : fin;
};

function deuxPoints({ suspectes }) {
  return suspectes.filter(estEntete).flatMap((instruction) => {
    let lambdas = 0;
    for (const { texte } of dehors(instruction)) {
      if (texte === 'lambda') lambdas += 1;
      else if (texte === ':' && lambdas === 0) return [];
      else if (texte === ':') lambdas -= 1;
    }
    const { a } = instruction.jetons.at(-1);
    return [{ de: a, a, essais: [[ajout(a, ':')]] }];
  });
}

// All those of an instruction together: « print(int(x » needs both.
function ouvert({ ligneMoteur, instructions, jetons, ouverts }) {
  // A string without its quote on the line of MicroPython may hide what closes a bracket
  // of the lines above.
  const douteux = jetons.some((j) => j.ouvert && j.ligne === ligneMoteur);
  const premiere = douteux ? ligneMoteur : 1;
  return instructions.flatMap((instruction, n) => {
    const siens = ouverts.filter((o) => dansInstruction(o, instruction)).reverse();
    const premier = siens.at(-1);
    if (!premier || premier.ligne > ligneMoteur || premier.ligne < premiere) return [];
    // Where the lines stop being more to the right than the one of the bracket.
    let suite = n;
    while (instructions[suite + 1]?.colonne > instruction.colonne) suite += 1;
    const fins = [
      instruction.jetons.at(-1).a,
      instructions[suite].jetons.at(-1).a,
      jetons.findLast((j) => j.fin < ligneMoteur)?.a,
    ].filter((position) => position >= siens[0].a);
    const fermer = (place) => siens.map((o) => ajout(place(o), fermetures([o])));
    const essais = [...new Set(fins)].map((fin) => fermer((o) => o.coupePar?.de ?? fin));
    // At the end of its line, before the colon of a header or the comma of a list.
    const finDeSaLigne = (o) => {
      const dernier = jetons.findLast((j) => j.ligne === o.ligne);
      return /^[,:]$/.test(dernier.texte) ? dernier.de : dernier.a;
    };
    essais.push(fermer(finDeSaLigne));
    return [{ detail: premier.texte, de: premier.de, a: premier.a, essais }];
  });
}

function fermeEnTrop({ ligneMoteur, enTrop }) {
  const [premier, ...autres] = enTrop.filter((j) => j.ligne === ligneMoteur);
  if (!premier) return [];
  const { texte, de, a } = premier;
  return [{ detail: texte, de, a, essais: [[premier, ...autres].map((j) => ({ ...j, par: '' }))] }];
}

function guillemet({ texte, ligneMoteur, jetons, texteOuvert }) {
  const hypothese = (jeton, essais, plus) => {
    const de = jeton.de + jeton.texte.indexOf(jeton.guillemet);
    const a = Math.min(finDeLigne(texte, de), jeton.a);
    return { detail: jeton.guillemet, de, a, essais, ...plus };
  };
  const simple = jetons.find((j) => j.ouvert && j.ligne === ligneMoteur);
  if (simple?.guillemet.length === 1) {
    const fin = simple.texte.match(/[\s)\]}:,]*$/).index;
    const contenu = simple.texte.slice(0, fin);
    const voisin = jetons.some(
      (j) => j.guillemet === simple.guillemet && j.ligne === simple.ligne && j.de < simple.de,
    );
    // Is it a quote that ends something? (a, b'), or 'l'arbre', or 'C:\' where the \ takes it.
    if (/\\['"]$|^[a-z]+['"]$/i.test(contenu) || (voisin && contenu.length === 1)) return [];
    const places = [simple.a, simple.de + fin];
    return [
      hypothese(
        simple,
        places.map((p) => [ajout(p, simple.guillemet)]),
      ),
    ];
  }
  if (texteOuvert?.guillemet.length !== 3) return [];
  const hypotheses = [
    hypothese(texteOuvert, [[ajout(texte.length, `\n${texteOuvert.guillemet}`)]]),
  ];
  // An earlier """ without its end takes the start of the next one as its end, and all the
  // strings below are inside out.
  const plusHaut = jetons.findLast(
    (j) => j.guillemet?.length === 3 && j.fin > j.ligne && j.fin <= ligneMoteur && !j.ouvert,
  );
  if (plusHaut) {
    const essai = [ajout(finDeLigne(texte, plusHaut.de), plusHaut.guillemet)];
    hypotheses.push(hypothese(plusHaut, [essai], { ligneAPasser: ligneMoteur }));
  }
  return hypotheses;
}

function egal({ suspectes }) {
  return suspectes.flatMap((instruction) => {
    if (!CONDITIONS.test(motDe(instruction))) return [];
    // Not the one of a named argument: f(a=1).
    const groupe = (o) => o.texte === '(' && !suitUneValeur(o, instruction.jetons);
    const signes = instruction.jetons.filter(
      (j) => j.texte === '=' && (dehors(instruction).includes(j) || groupe(j.dans)),
    );
    if (!signes.length) return [];
    const { de, a } = signes[0];
    return [{ de, a, essais: [signes.map((s) => ({ de: s.de, a: s.a, par: '==' }))] }];
  });
}

// The header without a block just before the line of MicroPython.
function sansBloc({ texte, instructions, ici, rang }) {
  const entete = instructions[rang - 1];
  const signe = entete && deuxPointsFinal(entete);
  if (!signe || ici?.colonne > entete.colonne) return null;
  const mot = motDe(entete);
  const suivant = motDe(ici);
  // Shifting this line would not make it the block of the header.
  const autreChose =
    !ici ||
    ici.colonne < entete.colonne ||
    Object.hasOwn(CHAINES, suivant) ||
    suivant === 'class' ||
    (suivant === 'def' && mot !== 'class') ||
    (ici.jetons[0].texte === '@' && mot !== 'class') ||
    /\n[ \t]+#/.test(texte.slice(signe.a, ici.debut));
  return { entete, signe, mot, suivant, decalable: !autreChose };
}

function blocVide(lu) {
  const trouve = sansBloc(lu);
  if (!trouve?.decalable) return [];
  const { debut, jetons } = lu.ici;
  const { de, a } = jetons[0];
  const marge = `${trouve.entete.marge}    `;
  return [
    { de, a: Math.min(a, finDeLigne(lu.texte, de)), essais: [[{ de: debut, a: de, par: marge }]] },
  ];
}

function blocVideFin(lu) {
  const trouve = sansBloc(lu);
  if (!trouve || trouve.decalable) return [];
  const { entete, signe, mot, suivant } = trouve;
  const seul = mot === 'try' && !/^(except|finally)$/.test(suivant);
  const bloc = seul ? ` pass\n${entete.marge}except: pass` : ' pass';
  return [{ de: signe.de, a: signe.a, essais: [[ajout(signe.a, bloc)]] }];
}

function trySeul({ texte, instructions, ici, rang }) {
  let plusProche = Infinity;
  for (let n = rang - 1; n >= 0; n -= 1) {
    const instruction = instructions[n];
    const { colonne, marge, jetons } = instruction;
    const dedans = colonne < plusProche;
    plusProche = Math.min(plusProche, colonne);
    if (!dedans || motDe(instruction) !== 'try' || colonne < (ici?.colonne ?? 0)) continue;
    if (n === rang - 1 && deuxPointsFinal(instruction)) return []; // blocVideFin
    const fin = finDeLigne(texte, instructions[rang - 1].jetons.at(-1).a);
    const essais = [[ajout(fin, `\n${marge}except: pass`)]];
    if (/^(except|finally)$/.test(motDe(ici)))
      essais.push([{ de: ici.debut, a: ici.jetons[0].de, par: marge }]);
    return [{ de: jetons[0].de, a: jetons[0].a, essais }];
  }
  return [];
}

function tropDecale({ avant, instructions, enTrop, ici, rang }) {
  if (avant.message !== 'unexpected indent' || !ici) return [];
  // The lines of a list are read alone after a ) too many: they are not too far right.
  if (enTrop.some((j) => j.ligne >= ici.ligne)) return [];
  const { debut, jetons } = ici;
  const { de } = jetons[0];
  const marge = instructions[rang - 1]?.marge ?? '';
  return [{ de: debut, a: de, essais: [[{ de: debut, a: de, par: marge }]] }];
}

// MicroPython gives the line before the mistake.
function decalageInconnu({ avant, ligneMoteur, instructions }) {
  if (!avant.message.startsWith('unindent')) return [];
  const rang = instructions.findIndex((i) => i.ligne > ligneMoteur);
  if (rang < 0) return [];
  const { debut, jetons, colonne } = instructions[rang];
  const { de } = jetons[0];
  const blocs = [];
  for (let n = rang - 1; n >= 0; n -= 1) {
    if (instructions[n].colonne < (blocs.at(-1)?.colonne ?? Infinity)) blocs.push(instructions[n]);
  }
  const ecart = (bloc) => Math.abs(bloc.colonne - colonne);
  const proches = blocs.sort((x, y) => ecart(x) - ecart(y)).slice(0, 3);
  return [
    { de: debut, a: de, essais: proches.map(({ marge }) => [{ de: debut, a: de, par: marge }]) },
  ];
}

function orphelin({ instructions, ici, rang }) {
  const mot = motDe(ici);
  if (!Object.hasOwn(CHAINES, mot)) return [];
  const voisin = instructions.slice(0, rang).findLast((i) => i.colonne <= ici.colonne);
  if (voisin?.colonne === ici.colonne && CHAINES[mot].test(motDe(voisin))) return [];
  const { de, a } = ici.jetons[0];
  // except E as e: all of it goes, up to the colon.
  const signe = dehors(ici).find((j) => j.texte === ':');
  const fin = mot === 'except' ? (signe?.de ?? ici.jetons.at(-1).a) : a;
  const par = mot === 'elif' ? 'if' : 'if 1';
  return [{ detail: mot, de, a, essais: [[{ de, a: fin, par }]] }];
}

// Two values side by side, the second one where MicroPython stops. Only when nothing else
// can be missing there: « print(il fait beau) » has no quotes, not no comma.
function virgule({ texte, ligneMoteur, jetons, instructions }) {
  const rang = jetons.findIndex(
    (jeton, n) =>
      jeton.ligne === ligneMoteur &&
      jeton.dans &&
      finitUneValeur(jetons[n - 1]) &&
      (estValeur(jeton) || jeton.texte === '{'),
  );
  if (rang < 0) return [];
  const [avant, apres, suivant] = jetons.slice(rang - 1, rang + 2);
  const signe = apres.dans;
  const contient = (car) => jetons.some((j) => j.dans === signe && j.texte === car);
  const instruction = instructions.find((i) => dansInstruction(apres, i));
  const connu = (mot) => jetons.filter((j) => j.texte === mot.texte).length > 1;
  const colles = avant.a === apres.de;
  const douteux =
    !signe.ferme ||
    // A line that starts as the one of the bracket: « print('a' », then « print('b')) ».
    (apres.ligne > avant.fin && margeDe(texte, apres).colonne <= instruction.colonne) ||
    instruction.jetons.some((j) => j.ouvert) ||
    // 'l'arbre', and f"..." with another letter than f.
    (colles && (avant.guillemet === "'" || apres.sorte === 'texte')) ||
    // 1 000
    (/^\d{1,3}$/.test(avant.texte) && /^\d{3}$/.test(apres.texte)) ||
    (avant.sorte === 'mot' &&
      apres.sorte === 'mot' &&
      !(connu(avant) && (connu(apres) || suivant?.texte === '='))) ||
    // {'a' 1}: a colon.
    (signe.texte === '{' && !contient(':')) ||
    // (a b) * 2 or t[i 1]: maybe another sign, unless there are several values.
    (signe.texte === (suitUneValeur(signe, jetons) ? '[' : '(') && !contient(','));
  if (douteux) return [];
  return [{ de: avant.a, a: avant.a, essais: [[ajout(avant.a, ',')]] }];
}

// In the order in which they are tried.
const REGLES = {
  deuxPoints,
  ouvert,
  fermeEnTrop,
  guillemet,
  egal,
  blocVide,
  blocVideFin,
  trySeul,
  tropDecale,
  decalageInconnu,
  orphelin,
  virgule,
};

// --- The diagnosis ---

// What the rules read. ici: the instruction where MicroPython stops, undefined after the
// last one; rang: its place; suspectes: it, and those above that leave something open.
function contexte(texte, lecture, avant) {
  const ligneMoteur = avant.ligne;
  const { instructions } = lecture;
  let rang = instructions.findIndex((i) => i.fin >= ligneMoteur);
  if (rang < 0) rang = instructions.length;
  const ici = instructions[rang];
  const suspectes = instructions.filter(
    (i) => i === ici || (i.ligne < ligneMoteur && i.jetons.some((j) => j.ferme === null)),
  );
  return { texte, avant, ligneMoteur, ...lecture, ici, rang, suspectes };
}

function guillemetCourbe({ jetons, texteOuvert }) {
  // After a """ without its end, what is outside the strings is no longer known.
  const triple = texteOuvert?.guillemet.length === 3;
  const limite = triple ? jetons.find((j) => j.guillemet?.length === 3).de : Infinity;
  const mot = jetons.find((j) => j.sorte === 'mot' && j.de < limite && COURBE.test(j.texte));
  if (!mot) return null;
  const de = mot.de + mot.texte.search(COURBE);
  return { cause: 'guillemetCourbe', detail: mot.texte[de - mot.de], de, a: de + 1 };
}

// 'return' outside function, 'break'/'continue' outside loop: MicroPython says it all.
function horsDePlace({ message, ligne }, { jetons }) {
  const mots = message.match(/^('\w+'(?:\/'\w+')*) outside (function|loop)$/);
  if (!mots) return null;
  const mot = jetons.find((j) => j.ligne === ligne && mots[1].includes(`'${j.texte}'`));
  if (!mot) return null;
  const cause = mots[2] === 'loop' ? 'horsBoucle' : 'horsFonction';
  return { cause, detail: mot.texte, de: mot.de, a: mot.a };
}

// The line of MicroPython, or the last one with something above it.
function ligneEntiere(texte, ligneMoteur) {
  const lignes = texte.split('\n').slice(0, ligneMoteur);
  while (lignes.length > 1 && !lignes.at(-1).trim()) lignes.pop();
  const derniere = lignes.pop();
  const debut = lignes.reduce((somme, l) => somme + l.length + 1, 0);
  const de = debut + derniere.search(/\S|$/);
  return { cause: 'autre', detail: null, de, a: debut + derniere.trimEnd().length };
}

function chercher(texte, lecture, avant, compiler) {
  const lu = contexte(texte, lecture, avant);
  const hypotheses = Object.entries(REGLES).flatMap(([cause, regle]) =>
    regle(lu).map((h) => ({ cause, detail: null, ligne: ligneDe(texte, h.de), ...h })),
  );
  const prouvee = ({ ligne, ligneAPasser = ligne }, essais) =>
    essais.some((essai) => faitAvancer(texte, essai, { ligne: ligneAPasser, avant, compiler }));
  const seule = hypotheses.find((h) => prouvee(h, h.essais));
  if (seule) return seule;
  // Two mistakes on the same line: only both repairs go further.
  for (const [n, h] of hypotheses.entries()) {
    for (const autre of hypotheses.slice(n + 1)) {
      if (autre.ligne !== h.ligne || autre.cause === h.cause) continue;
      // At the same place, a quote goes before a bracket, and a bracket before a colon.
      const ensemble = autre.essais.flatMap((e) => h.essais.map((f) => [...e, ...f]));
      if (prouvee(h, ensemble)) return h.de <= autre.de ? h : autre;
    }
  }
  return null;
}

const ligneDe = (texte, position) => texte.slice(0, position).split('\n').length;

// diagnostiquer(texte, compiler) -> null for a correct text, else
//   { cause, detail, de, a, ligne, ligneMoteur }
// de, a: the place of the cause, equal for a missing sign; ligne: the line of de;
// ligneMoteur: the one of MicroPython, null when it accepts the text; detail: the sign or
// the word at fault, or null. One mistake at a time, and « autre » when no cause is sure:
// a wrong explanation is worse than a general message.
export function diagnostiquer(texte, compiler) {
  const avant = compiler(texte);
  const lecture = lire(texte);
  let faute = guillemetCourbe(lecture);
  if (!faute && !avant) return null;
  if (!faute)
    faute = estDansLeSens(avant)
      ? horsDePlace(avant, lecture)
      : chercher(texte, lecture, avant, compiler);
  const { cause, detail, de, a } = faute ?? ligneEntiere(texte, avant.ligne);
  return { cause, detail, de, a, ligne: ligneDe(texte, de), ligneMoteur: avant?.ligne ?? null };
}
