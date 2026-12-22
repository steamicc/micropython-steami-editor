/* global __dirname */
// The build of basedpyright for the browser (packages/browser-pyright), with two changes made
// from outside its sources. Copied there by construire.sh.
// - No types of desktop Python: the editor gives those of MicroPython.
// - One language, made of codes: « symbolIsUndefined|{name} ». The editor has the sentences.
const { existsSync, readFileSync, readdirSync, writeFileSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { experiments, rspack } = require('@rspack/core');
const leur = require('./rspack.config.js');

const TEXTES = resolve(__dirname, '../pyright-internal/src/localization/package.nls.en-us.json');
const LANGUE = /package\.nls\.([a-z-]+)\.json$/;

function codes(table) {
  const code = (cle, valeur) => {
    const texte = valeur.message ?? valeur;
    return [cle, ...new Set(texte.match(/\{\w+\}/g) ?? [])].join('|');
  };
  return Object.fromEntries(
    Object.entries(table).map(([groupe, textes]) => [
      groupe,
      Object.fromEntries(Object.entries(textes).map(([cle, v]) => [cle, code(cle, v)])),
    ]),
  );
}

const CODES = resolve(__dirname, 'codes.json');
const VIDE = resolve(__dirname, 'vide.json');
writeFileSync(CODES, JSON.stringify(codes(JSON.parse(readFileSync(TEXTES, 'utf8')))));
writeFileSync(VIDE, '{}');

// The licences of the packages that the build takes, for the page that serves it.
class Licences {
  apply(compiler) {
    compiler.hooks.done.tap('Licences', ({ compilation }) => {
      const dossiers = new Set();
      for (const { resource } of compilation.modules) {
        const [dossier] = /^.*\/node_modules\/(?:@[^/]+\/)?[^/]+/.exec(resource ?? '') ?? [];
        if (dossier) dossiers.add(dossier);
      }
      const textes = [...dossiers].sort().flatMap((dossier) => {
        if (!existsSync(join(dossier, 'package.json'))) return [];
        const { name, version, license } = JSON.parse(readFileSync(join(dossier, 'package.json')));
        const fichier = readdirSync(dossier).find((nom) => /^licen[cs]e/i.test(nom));
        const texte = fichier ? readFileSync(join(dossier, fichier), 'utf8').trim() : license;
        return [`\n---\n\n${name} ${version}\n\n${texte}\n`];
      });
      writeFileSync(join(__dirname, 'licences.txt'), textes.join(''));
    });
  }
}

module.exports = async (env, argv) => {
  const config = await leur(env, argv);
  return {
    ...config,
    devtool: false,
    plugins: [
      ...config.plugins.filter((p) => !(p instanceof experiments.VirtualModulesPlugin)),
      new experiments.VirtualModulesPlugin({
        'node_modules/typeshed-json': 'module.exports = {};',
      }),
      new rspack.NormalModuleReplacementPlugin(LANGUE, (demande) => {
        demande.request = LANGUE.exec(demande.request)[1] === 'en-us' ? CODES : VIDE;
      }),
      new Licences(),
    ],
  };
};
