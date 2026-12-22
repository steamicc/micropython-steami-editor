// The codes of Pyright (apps/editor/pyright/README.md) in our words.
const SORTES = {
  symbolIsUndefined: 'nom',
  memberAccess: 'membre',
  moduleUnknownMember: 'membre',
  importSymbolUnknown: 'import',
  expectedCloseParen: 'signeOuvert',
  expectedCloseBracket: 'signeOuvert',
  expectedCloseBrace: 'signeOuvert',
  expectedColon: 'deuxPoints',
  stringUnterminated: 'texteSansFin',
  formatStringUnterminated: 'texteSansFin',
  expectedNewlineOrSemicolon: 'finDeLigne',
  expectedExpr: 'expression',
  expectedIndentedBlock: 'bloc',
  unexpectedIndent: 'decalageEnTrop',
  inconsistentIndent: 'decalageSansBloc',
  inconsistentTabs: 'tabulations',
  tryWithoutExcept: 'trySeul',
  returnOutsideFunction: 'horsFonction',
  yieldOutsideFunction: 'horsFonction',
  awaitNotInAsync: 'horsFonction',
  breakOutsideLoop: 'horsBoucle',
  continueOutsideLoop: 'horsBoucle',
};

// regle: the rule that found it; none for a mistake of writing. null: not for us, as memberSet:
// led.compteur = 3 is right, the object takes it.
export const sorteDe = (code, regle) =>
  Object.hasOwn(SORTES, code) ? SORTES[code] : regle ? null : 'autre';
