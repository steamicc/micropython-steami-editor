import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { lireReglagePartageFichier } from './scripts/partage.mjs';
import { epinglesCarte, lireEpinglage, nomFirmware } from './scripts/telecharger-firmware.mjs';
import { NOM_PAGE_PARTAGE, pagePartage } from './src/partage/page.mjs';
import { TEXTES } from './src/textes/fr.mjs';

// Version of the editor: the last editor-v* tag, without its prefix, followed
// by -N-gSHA when the build is N commits after it (0.1.0-3-gabc1234). A
// shallow clone (CI) has no tag: "dev".
function versionEditeur() {
  try {
    const tag = execSync("git describe --tags --match 'editor-v*'", {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return tag.replace(/^editor-v/, '') || 'dev';
  } catch {
    return 'dev';
  }
}

// The pinned firmware (epinglage/firmware.json); scripts/telecharger-firmware.mjs
// puts its .bin in public/firmware/ before the build.
function firmware() {
  const epinglage = lireEpinglage(
    JSON.parse(readFileSync(new URL('./epinglage/firmware.json', import.meta.url), 'utf8')),
  );
  return { ...epinglage, fichier: nomFirmware(epinglage.version) };
}

const lireJson = (nom) =>
  JSON.parse(readFileSync(new URL(`./epinglage/${nom}`, import.meta.url), 'utf8'));

// The names of the libraries served beside the firmware, which the build has just
// put in public/bibliotheques/ (scripts/bibliotheques.mjs), and of their files.
function bibliotheques() {
  const index = JSON.parse(
    readFileSync(new URL('./public/bibliotheques/index.json', import.meta.url), 'utf8'),
  );
  return index.bibliotheques.map(({ nom, condition, fichiers }) => ({
    nom,
    ...(condition && { condition }),
    fichiers: fichiers.map((f) => ({ nom: f.nom })),
  }));
}

// The extensions of the simulator that the site offers, { version, catalogue }, which the
// build has just put in public/extensions/ (scripts/extensions.mjs).
const extensions = () =>
  JSON.parse(readFileSync(new URL('./public/extensions/index.json', import.meta.url), 'utf8'));

// The sharing service: null while epinglage/partage.json is empty (nothing changes
// in the editor), otherwise { adresse, responsable, contact, joursJournaux }.
// PARTAGE_REGLAGE names another file, for the trials.
const partage = lireReglagePartageFichier();

export default defineConfig({
  // EDITEUR_SORTIE: another output folder, so that two builds can live side by side.
  build: {
    outDir: process.env.EDITEUR_SORTIE || 'dist',
    rolldownOptions: {
      output: {
        // Stable vendor and workspace-library chunks keep their hash across
        // editor releases and keep the entry chunk under Vite's 500 kB limit
        // without adding waterfall requests on first paint.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules\/(react|react-dom|scheduler)\// },
            {
              name: 'codemirror',
              test: /node_modules\/(@codemirror|@lezer|style-mod|w3c-keyname|crelt)\//,
            },
            {
              name: 'terminal',
              test: /node_modules\/@xterm\//,
            },
            {
              name: 'vendor',
              test: /node_modules\/(react-resizable-panels|fflate|idb)\//,
            },
            {
              name: 'board-connection',
              test: /packages\/board-connection\//,
            },
            {
              name: 'partage',
              test: /packages\/partage\//,
            },
          ],
        },
      },
    },
  },
  plugins: [
    react(),
    {
      // The page title comes from the same strings as the rest of the interface.
      name: 'titre-page',
      transformIndexHtml: (html) => html.replace('%TITRE%', TEXTES.titrePage),
    },
    {
      // The information page exists only when the service is open.
      name: 'page-partage',
      generateBundle() {
        if (!partage) return;
        this.emitFile({ type: 'asset', fileName: NOM_PAGE_PARTAGE, source: pagePartage(partage) });
      },
    },
  ],
  define: {
    __PARTAGE__: JSON.stringify(partage),
    __VERSION_EDITEUR__: JSON.stringify(versionEditeur()),
    __FIRMWARE__: JSON.stringify(firmware()),
    // Which programs need a library, known without its index (src/carte/bibliotheques.mjs).
    __BIBLIOTHEQUES__: JSON.stringify(bibliotheques()),
    // The menu of « Appareils voisins » (src/simulateur/extensions/catalogue.mjs).
    __EXTENSIONS__: JSON.stringify(extensions()),
    // The DAPLink and the radio stack the board should have (src/carte/radio.mjs).
    __EPINGLES_CARTE__: JSON.stringify(
      epinglesCarte({ daplink: lireJson('daplink.json'), pile: lireJson('pile-radio.json') }),
    ),
  },
});
