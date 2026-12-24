// The page of the demo, apart from the editor: `npm run build:demo -w apps/editor`, in dist-demo/.
// Its folder can be served at any address. It holds the engine (public/simulateur/), of the same
// commit as the page.
import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const MOTEUR = ['micropython.mjs', 'micropython.wasm', 'lib.json'];
// Imported by the engine: the page reads the others (telechargement.mjs).
const [MODULE, ...LUS] = MOTEUR;

const contenus = Object.fromEntries(
  [MODULE, ...LUS].map((nom) => [
    nom,
    readFileSync(new URL(`../public/simulateur/${nom}`, import.meta.url)),
  ]),
);

export default defineConfig({
  root: import.meta.dirname,
  base: './',
  publicDir: false,
  build: { outDir: '../dist-demo', emptyOutDir: true },
  define: {
    // In bytes, for the progress of the loading.
    __TAILLES__: JSON.stringify(Object.fromEntries(LUS.map((nom) => [nom, contenus[nom].length]))),
  },
  plugins: [
    react(),
    {
      name: 'moteur',
      generateBundle() {
        for (const [nom, source] of Object.entries(contenus)) {
          this.emitFile({ type: 'asset', fileName: `simulateur/${nom}`, source });
        }
      },
    },
  ],
});
