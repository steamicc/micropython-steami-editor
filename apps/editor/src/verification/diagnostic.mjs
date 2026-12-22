// The cause of a syntax error. MicroPython only gives a line, sometimes far from the
// cause: the rules below look for it around that line. Pure.
import { estDansLeSens } from './compilation.mjs';
import { fermetures, lire, margeDe } from './lecture.mjs';

// What one text may cost: a check must stay short.
const COMPILATIONS_MAX = 40;

const COURBE = /[“”„‟‘’‚‛«»]/;
const ENTETES = /^(if|elif|else|for|while|with|try|except|finally|def|class)$/;
const CONDITIONS = /^(if|elif|while)$/;
const MOTS_CLES =
  /^(and|as|assert|async|await|break|class|continue|def|del|elif|else|except|finally|for|from|global|if|import|in|is|lambda|nonlocal|not|or|pass|raise|return|try|while|with|yield)$/i;

const LOGIQUE = /^([<>]=?|[=!]=|and|or|not|in|is)$/;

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
// text for a line of the copy: a repair may add lines, or join two.
function reparerCopie(texte, changements) {
  const tries = [...changements].sort((x, y) => x.de - y.de);
  const ajouts = [];
  let copie = '';
  let fait = 0;
  for (const { de, a, par } of tries) {
    copie += texte.slice(fait, de) + par;
    fait = a;
    const lignes = par.split('\n').length - texte.slice(de, a).split('\n').length;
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

// Whether a header has its colon, which is not the one of a lambda.
function aDeuxPoints(instruction) {
  let lambdas = 0;
  for (const { texte } of dehors(instruction)) {
    if (texte === 'lambda') lambdas += 1;
    else if (texte === ':' && lambdas === 0) return true;
    else if (texte === ':') lambdas -= 1;
  }
  return false;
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

const estOuvrant = (jeton) => /^[([{]$/.test(jeton?.texte);

const finDeLigne = (texte, position) => {
  const fin = texte.indexOf('\n', position);
  return fin < 0 ? texte.length : fin;
};

// The margin of an instruction, from its line to its first word.
const lieuDeMarge = ({ debut, marge }) => ({ de: debut, a: debut + marge.length });

// Tabs mixed with spaces: neither margin starts as the other, so the lines may not be where
// they look. A tab goes to a multiple of 8 for MicroPython, of 4 on the screen.
const melangees = (x, y) => !x.marge.startsWith(y.marge) && !y.marge.startsWith(x.marge);

const colonneVue = ({ marge }) =>
  [...marge].reduce((n, car) => (car === '\t' ? n - (n % 4) + 4 : n + 1), 0);
const paraissentAlignees = (x, y) => x.colonne !== y.colonne && colonneVue(x) === colonneVue(y);

// The instructions above this rank whose margins count for it, the nearest first: those of
// the blocks that are not over just before it.
function auDessus(instructions, rang) {
  let plusProche = Infinity;
  return instructions
    .slice(0, rang)
    .reverse()
    .filter(({ colonne }) => {
      if (colonne > plusProche) return false;
      plusProche = colonne;
      return true;
    });
}

function deuxPoints({ suspectes }) {
  return suspectes.filter(estEntete).flatMap((instruction) => {
    if (aDeuxPoints(instruction)) return [];
    const { a } = instruction.jetons.at(-1);
    return [{ de: a, a, essais: [[ajout(a, ':')]] }];
  });
}

// When the string without its quote on this line was cut by Enter: what starts the next
// line, where the quote is; else null.
function suiteDuTexte(jetons, ligne) {
  const seul = jetons.find((j) => j.ouvert && j.ligne === ligne);
  const suite = seul && jetons.find((j) => j.ligne > ligne);
  const fin = suite && jetons.find((j) => j.ouvert && j.ligne === suite.ligne);
  return fin && fin.guillemet === seul.guillemet ? suite : null;
}

// All those of an instruction together: « print(int(x » needs both.
function ouvert({ ligneMoteur, instructions, jetons, ouverts }) {
  // A string without its quote on the line of MicroPython may hide what closes a bracket
  // of the lines above.
  const douteux = jetons.some((j) => j.ouvert && j.ligne === ligneMoteur);
  const premiere = douteux ? ligneMoteur : 1;
  // What closes the brackets of a string cut by Enter is on the next line.
  const coupee = suiteDuTexte(jetons, ligneMoteur) ? ligneMoteur : 0;
  return instructions.flatMap((instruction, n) => {
    const siens = ouverts.filter((o) => dansInstruction(o, instruction)).reverse();
    const premier = siens.at(-1);
    if (!premier || premier.ligne > ligneMoteur || premier.ligne < premiere) return [];
    if (premier.ligne === coupee) return [];
    // Where the lines stop being more to the right than the one of the bracket.
    let suite = n;
    while (instructions[suite + 1]?.colonne > instruction.colonne) suite += 1;
    const fins = [
      instruction.jetons.at(-1).a,
      instructions[suite].jetons.at(-1).a,
      jetons.findLast((j) => j.fin < ligneMoteur)?.a,
    ].filter((position) => position >= siens[0].a);
    // Between two rows of a table, the comma went with the bracket.
    const signes = (o) => fermetures([o]) + (estOuvrant(o.coupePar) ? ',' : '');
    const essais = [...new Set(fins)].map((fin) =>
      siens.map((o) => ajout(o.coupePar?.de ?? fin, signes(o))),
    );
    // At the end of its line, before the colon of a header or the comma of a list.
    const finDeSaLigne = (o) => {
      const dernier = jetons.findLast((j) => j.ligne === o.ligne);
      return /^[,:]$/.test(dernier.texte) ? dernier.de : dernier.a;
    };
    essais.push(siens.map((o) => ajout(finDeSaLigne(o), fermetures([o]))));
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
    const essais = [simple.a, simple.de + fin].map((p) => [ajout(p, simple.guillemet)]);
    const coupe = suiteDuTexte(jetons, ligneMoteur);
    if (coupe) essais.push([{ de: simple.a, a: coupe.de, par: ' ' }]);
    return [hypothese(simple, essais)];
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
  const dessous = texte.slice(0, ici?.debut);
  const commente = [...dessous.slice(signe.a).matchAll(/\n[ \t]*#/g)].some(
    ({ 0: { length }, index }) =>
      margeDe(dessous, { de: signe.a + index + length - 1 }).colonne > entete.colonne,
  );
  // Shifting this line would not make it the block of the header.
  const autreChose =
    !ici ||
    ici.colonne < entete.colonne ||
    Object.hasOwn(CHAINES, suivant) ||
    suivant === 'class' ||
    (suivant === 'def' && mot !== 'class') ||
    (ici.jetons[0].texte === '@' && mot !== 'class') ||
    commente;
  const melange = !!ici && melangees(ici, entete);
  return { entete, signe, mot, suivant, commente, melange, decalable: !autreChose };
}

function blocVide(lu) {
  const trouve = sansBloc(lu);
  if (!trouve?.decalable) return [];
  const { debut, jetons } = lu.ici;
  const { de, a } = jetons[0];
  const marge = `${trouve.entete.marge}    `;
  const essais = [[{ de: debut, a: de, par: marge }]];
  if (trouve.melange) return [{ detail: 'tabulation', ...lieuDeMarge(lu.ici), essais }];
  return [{ de, a: Math.min(a, finDeLigne(lu.texte, de)), essais }];
}

function blocVideFin(lu) {
  const trouve = sansBloc(lu);
  if (!trouve || trouve.decalable) return [];
  const { entete, signe, mot, suivant, commente, melange } = trouve;
  const detail = commente ? 'commentaire' : null;
  const seul = mot === 'try' && !/^(except|finally)$/.test(suivant);
  const bloc = seul ? ` pass\n${entete.marge}except: pass` : ' pass';
  const essais = [[ajout(signe.a, bloc)]];
  if (melange) {
    const ligneAPasser = signe.ligne;
    return [{ detail: 'tabulation', ...lieuDeMarge(lu.ici), essais, ligneAPasser }];
  }
  return [{ detail, de: signe.de, a: signe.a, essais }];
}

const finDuTry = (instruction, colonne) =>
  instruction.colonne === colonne && /^(try|except|finally)$/.test(motDe(instruction));

function trySeul({ texte, instructions, ici, rang }) {
  let plusProche = Infinity;
  for (let n = rang - 1; n >= 0; n -= 1) {
    const instruction = instructions[n];
    const { colonne, marge, jetons } = instruction;
    const dedans = colonne < plusProche;
    plusProche = Math.min(plusProche, colonne);
    if (!dedans || motDe(instruction) !== 'try' || colonne < (ici?.colonne ?? 0)) continue;
    if (n === rang - 1 && deuxPointsFinal(instruction)) return []; // blocVideFin
    // Its except is there, further down: the line between them is at fault.
    const suivante = instructions
      .slice(rang)
      .find((i) => i.colonne < colonne || finDuTry(i, colonne));
    if (suivante?.colonne === colonne && motDe(suivante) !== 'try') return [];
    const fin = finDeLigne(texte, instructions[rang - 1].jetons.at(-1).a);
    const essais = [[ajout(fin, `\n${marge}except: pass`)]];
    if (/^(except|finally)$/.test(motDe(ici)))
      essais.push([{ de: ici.debut, a: ici.jetons[0].de, par: marge }]);
    if (ici && melangees(ici, instruction)) {
      const ligneAPasser = jetons[0].ligne;
      return [{ detail: 'tabulation', ...lieuDeMarge(ici), essais, ligneAPasser }];
    }
    return [{ de: jetons[0].de, a: jetons[0].a, essais }];
  }
  return [];
}

function tropDecale({ avant, instructions, enTrop, ici, rang }) {
  if (avant.message !== 'unexpected indent' || !ici) return [];
  // The lines of a list are read alone after a ) too many: they are not too far right.
  if (enTrop.some((j) => j.ligne >= ici.ligne)) return [];
  const lieu = lieuDeMarge(ici);
  const precedente = instructions[rang - 1];
  const detail = precedente && melangees(ici, precedente) ? 'tabulation' : null;
  return [{ detail, ...lieu, essais: [[{ ...lieu, par: precedente?.marge ?? '' }]] }];
}

// MicroPython gives the line before the mistake.
function decalageInconnu({ avant, ligneMoteur, instructions }) {
  if (!avant.message.startsWith('unindent')) return [];
  const rang = instructions.findIndex((i) => i.ligne > ligneMoteur);
  if (rang < 0) return [];
  const fautive = instructions[rang];
  const lieu = lieuDeMarge(fautive);
  const lignes = auDessus(instructions, rang);
  const blocs = lignes.filter(({ colonne }, n) => colonne !== lignes[n - 1]?.colonne);
  const melange =
    blocs.some((bloc) => melangees(fautive, bloc)) ||
    lignes.some((ligne) => paraissentAlignees(fautive, ligne));
  const ecart = (bloc) => Math.abs(bloc.colonne - fautive.colonne);
  const proches = blocs.sort((x, y) => ecart(x) - ecart(y)).slice(0, 3);
  const essais = proches.map(({ marge }) => [{ ...lieu, par: marge }]);
  return [{ detail: melange ? 'tabulation' : null, ...lieu, essais }];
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
  const essais = [[{ de, a: fin, par }]];
  // The line that it follows is there, but only looks aligned with it.
  const sien = (i) => CHAINES[mot].test(motDe(i)) && paraissentAlignees(ici, i);
  if (auDessus(instructions, rang).some(sien))
    return [{ detail: 'tabulation', ...lieuDeMarge(ici), essais }];
  return [{ detail: mot, de, a, essais }];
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
  const voisins = jetons.filter((j) => j.dans === signe && j !== signe.ferme);
  const contient = (car) => voisins.some((j) => j.texte === car);
  // The value or the entry where the comma would go, on each side.
  const estVirgule = (j) => j.texte === ',';
  const gauche = voisins.filter((j) => j.de < apres.de);
  const droite = voisins.filter((j) => j.de >= apres.de);
  const morceaux = [
    gauche.slice(gauche.findLastIndex(estVirgule) + 1),
    droite.slice(0, droite.some(estVirgule) ? droite.findIndex(estVirgule) : undefined),
  ];
  const instruction = instructions.find((i) => dansInstruction(apres, i));
  const connu = (mot) => jetons.filter((j) => j.texte === mot.texte).length > 1;
  const colles = avant.a === apres.de;
  const douteux =
    !signe.ferme ||
    avant.dans !== signe || // the end of a row that is never closed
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
    // 500 ms: a unit.
    (avant.sorte === 'nombre' && apres.sorte === 'mot' && suivant?.texte !== '=') ||
    // x == 3 y == 4: an « and ».
    morceaux.flat().some((j) => LOGIQUE.test(j.texte)) ||
    // {'a' 1}: a colon.
    (signe.texte === '{' && !morceaux.every((m) => m.some((j) => j.texte === ':'))) ||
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
const HORS_DE_PLACE = /^('\w+'(?:\/'\w+')*) outside (function|loop)$/;

// Whether the function, or the loop, is around this instruction on the screen only: tabs
// mixed with spaces.
function dedansALEcran(instructions, ici, cause) {
  const [bornes, voulu] =
    cause === 'horsBoucle'
      ? [/^(for|while|def|class)$/, /^(for|while)$/]
      : [/^(def|class)$/, /^def$/];
  let limite = colonneVue(ici);
  const autour = instructions.slice(0, instructions.indexOf(ici)).findLast((i) => {
    if (colonneVue(i) >= limite) return false;
    limite = colonneVue(i);
    return bornes.test(motDe(i));
  });
  return !!autour && voulu.test(motDe(autour)) && autour.colonne >= ici.colonne;
}

function horsDePlace({ message, ligne }, { jetons, instructions }) {
  const mots = message.match(HORS_DE_PLACE);
  if (!mots) return null;
  const mot = jetons.find((j) => j.ligne === ligne && mots[1].includes(`'${j.texte}'`));
  if (!mot) return null;
  const cause = mots[2] === 'loop' ? 'horsBoucle' : 'horsFonction';
  // Each token is in an instruction.
  const ici = instructions.find((i) => i.jetons.includes(mot));
  if (dedansALEcran(instructions, ici, cause))
    return { cause, detail: 'tabulation', ...lieuDeMarge(ici) };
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

function chercher(texte, lecture, avant, compilerCopie) {
  let reste = COMPILATIONS_MAX - 1; // the text itself
  const lu = contexte(texte, lecture, avant);
  const hypotheses = Object.entries(REGLES).flatMap(([cause, regle]) =>
    regle(lu).map((h) => ({ cause, detail: null, ligne: ligneDe(texte, h.de), ...h })),
  );
  const compiler = (copie) => {
    reste -= 1;
    return compilerCopie(copie);
  };
  const prouvee = ({ ligne, ligneAPasser = ligne }, essais) =>
    essais.some(
      (essai) => reste > 0 && faitAvancer(texte, essai, { ligne: ligneAPasser, avant, compiler }),
    );
  const seule = hypotheses.find((h) => prouvee(h, h.essais));
  if (seule) return seule;
  // Two mistakes on the same line: only both repairs go further.
  for (const [n, h] of hypotheses.entries()) {
    if (reste === 0) break;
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
// the word at fault, 'tabulation' for tabs mixed with spaces, or null. One mistake at a
// time, and « autre » when no cause is sure: a wrong explanation is worse than a general
// message.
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

// --- The line being written ---

// The try around the last instruction that nothing ends, the inner one first. dessous: the
// instruction below the cursor.
function trySansFin(instructions, dessous) {
  const trouves = [];
  let plusProche = Infinity;
  for (const instruction of instructions.toReversed()) {
    const { colonne } = instruction;
    if (colonne >= plusProche) continue;
    plusProche = colonne;
    if (motDe(instruction) !== 'try' || dessous?.colonne > colonne) continue;
    trouves.push(instruction);
  }
  return trouves;
}

// What ends the blocks at the end of this text: the one of a header, then the try.
function finDesBlocs(debut, dessous) {
  const { instructions, ouverts } = lire(debut);
  const derniere = instructions.at(-1);
  if (!derniere || ouverts.length) return ''; // a bracket is closed below: not the end
  const { marge, jetons } = derniere;
  const bloc = dessous?.colonne > derniere.colonne; // it is there, below
  let fin = '';
  if (estEntete(derniere) && !aDeuxPoints(derniere)) fin = bloc ? ':' : ': pass';
  else if (deuxPointsFinal(derniere) && !bloc) fin = `\n${marge}    pass`;
  else if (jetons[0].texte === '@') fin = `\n${marge}def a(): pass`;
  const excepts = trySansFin(instructions, dessous).map((t) => `\n${t.marge}except: pass`);
  return fin + excepts.join('');
}

// The words that start a block and follow nothing.
const DEBUTS = ['if', 'for', 'while', 'with', 'try', 'def', 'class'];

// What the word alone on the line of the cursor may become: exc -> except below a try, or the
// header of the block below.
function finsDuMot({ instructions }, ligne, dessous) {
  const derniere = instructions.at(-1);
  if (derniere?.ligne !== ligne || derniere.jetons.length > 1) return [];
  const { texte, de, a } = derniere.jetons[0];
  if (dessous?.colonne > derniere.colonne && DEBUTS.some((mot) => mot.startsWith(texte)))
    return [{ de, a, par: 'if a' }];
  const voisin = instructions.slice(0, -1).findLast((i) => i.colonne <= derniere.colonne);
  if (voisin?.colonne !== derniere.colonne) return [];
  return Object.keys(CHAINES)
    .filter((mot) => mot.startsWith(texte) && CHAINES[mot].test(motDe(voisin)))
    .map((mot) => ({ de, a, par: mot === 'elif' ? 'elif a' : mot }));
}

// What is left to write of the quote of this string: the end of a """ is typed in three times.
function finDuTexte({ texte, guillemet }) {
  const contenu = texte.slice(texte.indexOf(guillemet) + guillemet.length);
  let ecrits = guillemet.length - 1;
  while (!contenu.endsWith(guillemet.slice(0, ecrits))) ecrits -= 1;
  return guillemet.slice(ecrits);
}

// What may be left to write of a value: a name, the value of an argument or of a key, or
// both of them. In a string on one line, the end of a {} of an f-string.
const FINS_DE_VALEUR = ['', ' a', '=a', ': a', ' a: a'];
// On a line where nothing is written, a sign first would be the one forgotten on the line above.
const FINS_LIGNE_VIDE = ['', ' a'];
const FINS_DE_TEXTE = ['', '}', ' a}'];

// What may be written in the place of the element at the end of this text, in this bracket:
// « x for x ». None when it does not start on this line, or starts as the line of the
// bracket: it is rather the next instruction.
function autreElement(debut, { jetons }, signe, ligne) {
  const rang = jetons.findLastIndex((j) => j === signe || (j.dans === signe && j.texte === ','));
  const premier = jetons[rang + 1];
  if (premier?.ligne !== ligne) return [];
  const colonne = (jeton) => margeDe(debut, jeton).colonne;
  if (signe.ligne !== ligne && colonne(premier) <= colonne(signe)) return [];
  return [{ de: jetons[rang].a, a: debut.length, par: signe.texte === '{' ? '' : ' a' }];
}

// What the student may still write at the end of the line of the cursor, each one a change.
function suites(texte, fin, ligne) {
  const debut = texte.slice(0, fin);
  const lecture = lire(debut);
  const { jetons, texteOuvert } = lecture;
  const dessous = lire(texte.slice(fin)).instructions[0];
  const signe = lecture.ouverts.at(-1);
  const triple = texteOuvert?.guillemet.length === 3;
  // Those that the text below closes need nothing. Below an open """, nobody knows.
  const jamaisFermes = new Set(lire(texte).ouverts.map(({ de }) => de));
  const aFermer = lecture.ouverts.filter(({ de }) => triple || jamaisFermes.has(de));
  const signes = fermetures(aFermer);
  // After a comment, only the next line counts.
  const commente = !texteOuvert && debut.slice(jetons.at(-1)?.a ?? 0).includes('#');
  const ligneVide = jetons.at(-1)?.fin !== ligne;

  let changements;
  if (texteOuvert) {
    const guillemet = finDuTexte(texteOuvert);
    const fins = triple ? [''] : FINS_DE_TEXTE;
    changements = fins.map((par) => ajout(fin, par + guillemet));
  } else if (signe) {
    changements = [
      ...(ligneVide ? FINS_LIGNE_VIDE : FINS_DE_VALEUR).map((par) =>
        ajout(fin, (commente ? '\n' : '') + par),
      ),
      ...autreElement(debut, lecture, signe, ligne),
    ];
  } else {
    changements = [ajout(fin, ''), ...(commente ? [] : finsDuMot(lecture, ligne, dessous))];
  }
  // In a bracket closed below, other elements may follow.
  const virgules = aFermer.length < lecture.ouverts.length ? ['', ','] : [''];
  return changements.flatMap(({ de, a, par }) => {
    const element = par + signes;
    // Nor a comma alone: see FINS_LIGNE_VIDE.
    const fins = ligneVide && !element.trim() ? [''] : virgules;
    return fins.map((virgule) => {
      const ecrit = element + virgule;
      return { de, a, par: ecrit + finDesBlocs(debut.slice(0, de) + ecrit, dessous) };
    });
  });
}

// enCours(texte, faute, curseur, compiler) -> whether this mistake, from diagnostiquer(), may
// only be what the student has not written yet: the cursor is on its line, or something
// written at the cursor passes the rule of proof (what closes the brackets and the string,
// the end of a value, a block, an except). It takes 15 compilations at most.
export function enCours(texte, faute, curseur, compiler) {
  const ligne = ligneDe(texte, curseur);
  if (ligne === faute.ligne) return true;
  // Writing more does not take away a curly quote, nor a return outside a function.
  if (faute.cause === 'guillemetCourbe') return false;
  const avant = compiler(texte);
  if (!avant || HORS_DE_PLACE.test(avant.message)) return false;
  // At the end of the line: the editor writes the closing brackets after the cursor.
  const changements = suites(texte, finDeLigne(texte, curseur), ligne);
  // Any other refusal about the meaning (a key without its value, ...) comes once the whole
  // text is read: only a correct copy proves something.
  if (estDansLeSens(avant))
    return changements.some((c) => !compiler(reparerCopie(texte, [c]).texte));
  // MicroPython must go past its own line too: a sign too many would stop it before.
  const aPasser = Math.max(ligne, avant.ligne);
  return changements.some((c) => faitAvancer(texte, [c], { ligne: aPasser, avant, compiler }));
}
