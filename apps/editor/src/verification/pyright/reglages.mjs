// The settings of Pyright.
//
// Only the two rules about names: those about types say too much of a correct program. The
// closest version to MicroPython: later ones take match, earlier ones refuse :=.
export const REGLAGES = {
  typeCheckingMode: 'off',
  reportUndefinedVariable: 'error',
  reportAttributeAccessIssue: 'error',
  reportMissingModuleSource: false,
  reportWildcardImportFromLibrary: false,
  typeshedPath: '/typeshed/',
  // Neither linux nor another one: both branches of « if sys.platform » count.
  pythonPlatform: 'All',
  pythonVersion: '3.8',
};
