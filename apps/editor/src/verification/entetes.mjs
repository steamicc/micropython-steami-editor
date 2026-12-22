// The headers of blocks (if, def, ...), over the instructions of lecture.mjs. Pure.
const ENTETES = /^(if|elif|else|for|while|with|try|except|finally|def|class)$/;

// The word that says what an instruction is, the one after async.
export function motDe(instruction) {
  const [premier, second] = instruction?.jetons ?? [];
  const jeton = premier?.texte === 'async' && second ? second : premier;
  return jeton?.sorte === 'mot' ? jeton.texte : '';
}

export const estEntete = (instruction) => ENTETES.test(motDe(instruction));

// The tokens of an instruction that are in none of its brackets.
const dehors = ({ jetons }) => jetons.filter((j) => !j.dans || j.dans.de < jetons[0].de);

// The colon at the end of a header, before its block.
export function deuxPointsFinal(instruction) {
  if (!estEntete(instruction)) return null;
  const dernier = instruction.jetons.at(-1);
  return dernier.texte === ':' && dehors(instruction).includes(dernier) ? dernier : null;
}

// Whether a header has its colon, which is not the one of a lambda.
export function aDeuxPoints(instruction) {
  let lambdas = 0;
  for (const { texte } of dehors(instruction)) {
    if (texte === 'lambda') lambdas += 1;
    else if (texte === ':' && lambdas === 0) return true;
    else if (texte === ':') lambdas -= 1;
  }
  return false;
}
