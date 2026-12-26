// Charge le code MicroPython de la sonde écouteur radio (si présent dans
// .external/micropython-steami-sample/examples/kit-cyber/ecouteur/main.py) et
// vérifie la présence du binaire Arduino précompilé
// (static/exemples-arduino-sample/kit-cyber/ecouteur.bin).
// Publie ces informations en données globales (`usePluginData('wiki-sonde-ecouteur')`)
// pour le composant <EcouteurRadio>. Sans prebuild ou avant épinglage des sondes,
// codeMicroPython vaut null et arduinoDisponible vaut false, sans bloquer le build.
const fs = require('node:fs');
const path = require('node:path');

module.exports = function pluginSondeEcouteur(context) {
  const fichierMpy = path.join(
    context.siteDir,
    '.external',
    'micropython-steami-sample',
    'examples',
    'kit-cyber',
    'ecouteur',
    'main.py',
  );
  const fichierBin = path.join(
    context.siteDir,
    'static',
    'exemples-arduino-sample',
    'kit-cyber',
    'ecouteur.bin',
  );
  return {
    name: 'wiki-sonde-ecouteur',
    async loadContent() {
      let codeMicroPython = null;
      try {
        codeMicroPython = fs.readFileSync(fichierMpy, 'utf-8');
      } catch {
        codeMicroPython = null;
      }
      const arduinoDisponible = fs.existsSync(fichierBin);
      return { codeMicroPython, arduinoDisponible };
    },
    async contentLoaded({ content, actions }) {
      actions.setGlobalData(content);
    },
    getPathsToWatch() {
      return [fichierMpy, fichierBin];
    },
  };
};
