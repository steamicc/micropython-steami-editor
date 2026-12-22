// The decorators of machine code that the engine runs as plain Python; a line of its own
// each, which becomes empty: the numbers of the lines stay those of the program.
const CODE_MACHINE = /^[ \t]*@(?:micropython\.)?(?:native|viper)[ \t]*(?:#.*)?$/gm;

export function sansCodeMachine(texte) {
  return texte.replace(CODE_MACHINE, '');
}
