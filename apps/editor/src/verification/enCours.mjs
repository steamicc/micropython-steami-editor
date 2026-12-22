// Whether a mistake may only be what the student has not written yet.
import { estDansLeSens } from './compilation.mjs';
import { fermetures, lire, margeDe } from './lecture.mjs';

const ENTETES = /^(if|elif|else|for|while|with|try|except|finally|def|class)$/;
// What MicroPython says of a word out of its place.
const HORS_DE_PLACE = /^('\w+'(?:\/'\w+')*) outside (function|loop)$/;

// What an else, or an except, may follow.
const CHAINES = {
  else: /^(if|elif|else|for|while|try|except|finally)$/,
  elif: /^(if|elif|else)$/,
  except: /^(try|except|else|finally)$/,
  finally: /^(try|except|else|finally)$/,
};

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

const ajout = (position, par) => ({ de: position, a: position, par });

// The word that says what an instruction is, the one after async.
function motDe(instruction) {
  const [premier, second] = instruction?.jetons ?? [];
  const jeton = premier?.texte === 'async' && second ? second : premier;
  return jeton?.sorte === 'mot' ? jeton.texte : '';
}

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

const finDeLigne = (texte, position) => {
  const fin = texte.indexOf('\n', position);
  return fin < 0 ? texte.length : fin;
};

const ligneDe = (texte, position) => texte.slice(0, position).split('\n').length;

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

// enCours(texte, faute, curseur, compiler) -> whether this mistake, from trancher(), may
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
