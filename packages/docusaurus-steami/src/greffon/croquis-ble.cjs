// Liste des croquis Bluetooth du sample (voir outils/croquis-ble.mjs) : lit
// src/data/croquis-ble.json, écrit dans le prebuild, et la publie en données
// globales (usePluginData('wiki-croquis-ble')) pour EssayerExemple. Sans ce
// fichier, par exemple avec docusaurus build ou start lancé sans le prebuild,
// la liste est vide : le bouton « Vérifier la pile radio » n'apparaît pas
// sous les croquis du sample et le site se construit.
const fs = require('node:fs');
const path = require('node:path');

module.exports = function pluginCroquisBle(context) {
  const fichier = path.join(context.siteDir, 'src', 'data', 'croquis-ble.json');
  return {
    name: 'wiki-croquis-ble',
    async loadContent() {
      try {
        const ids = JSON.parse(fs.readFileSync(fichier, 'utf-8'));
        return Array.isArray(ids) ? ids : [];
      } catch {
        return [];
      }
    },
    async contentLoaded({ content, actions }) {
      actions.setGlobalData(content);
    },
    getPathsToWatch() {
      return [fichier];
    },
  };
};
