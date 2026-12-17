import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { lireEpinglage, nomFirmware } from './scripts/telecharger-firmware.mjs';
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
  return { version: epinglage.version, fichier: nomFirmware(epinglage.version) };
}

export default defineConfig({
  plugins: [
    react(),
    {
      // The page title comes from the same strings as the rest of the interface.
      name: 'titre-page',
      transformIndexHtml: (html) => html.replace('%TITRE%', TEXTES.titrePage),
    },
  ],
  define: {
    __VERSION_EDITEUR__: JSON.stringify(versionEditeur()),
    __FIRMWARE__: JSON.stringify(firmware()),
  },
});
