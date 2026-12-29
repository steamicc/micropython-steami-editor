# @steamicc/docusaurus-steami

What the [Docusaurus](https://docusaurus.io) sites about the [STeaMi](https://www.steami.cc/) board
share: the [STeaMi wiki](https://wiki.steami.cc) and the wiki of the
[LAB](https://wiki.labaixbidouille.com): the bar under a program, that tries it on the board or, for a
reader without a board, in a simulated one.

| Import                | What it shows                                                                                                                            |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `essayer-exemple`     | an Arduino example: « Essayer sur la carte », serial console, « Vérifier la pile radio »                                                 |
| `essayer-micropython` | a MicroPython program: « Simuler », « Essayer sur la carte », console and `>>>` line                                                     |
| `blocs`               | a program of the sample as blocks, with its code, in Vittascience or MakeCode                                                            |
| `selon`               | what a page says for Vittascience or for MakeCode, following the choice of `blocs`                                                       |
| `courbes`             | the curves of the numbers a program prints, folded, and their CSV                                                                        |
| `ecouteur-radio`      | the radio listener of the cybersecurity kit, in a page                                                                                   |
| `texte-console`       | the text of a console, in a `<pre>`: only the lines that change are written again                                                        |
| `tableau-jacdac`      | the Jacdac modules plugged on the board and their live values, as drawings that follow them or as curves, whatever program talks to them |
| `bloc`                | one block of the editor, in a sentence or a table                                                                                        |
| `simuler`             | the « Simuler » button alone                                                                                                             |
| `release-tabs`        | `ReleaseTabs`, `Release`, `ReleaseValue`: what depends on the series of the board                                                        |

The names, comments and sentences are in French, as the sites are.

The package is published as it is written, JSX and CSS modules included. Docusaurus compiles the
packages whose name contains `docusaurus`: do not rename it.

## What the site keeps

- `demo.json`, `{ "version": "X.Y.Z", "sha256": "…" }`: the pinned release `editor-vX.Y.Z` of this
  repository, whose archive `steami-demo-X.Y.Z.zip` holds the page of the simulated board.
- `static/isolation.js`: a copy of `service-worker/isolation` (see below).
- Its programs, their instructions, and the test scenarios.
- What the components read, at the same addresses in each site: `vendor/dapjs-2.3.0/`, `daplink/`,
  `micropython/`, `pile-radio/`, `exemples-arduino/`, `exemples-arduino-sample/`, `blocs/`, and the
  data of its plugins `wiki-croquis-ble`, `wiki-bibliotheques` and `wiki-blocs`.
- For the MicroPython libraries that « Essayer sur la carte » installs, the plugin
  `@steamicc/docusaurus-steami/greffon/bibliotheques` in its `plugins`, and the script that fetches
  their files into `static/micropython/lib/`, which checks them with
  `node node_modules/@steamicc/docusaurus-steami/src/outils/bibliotheques-micropython.mjs` (the
  commands are at the top of the file).
- For the blocks: the plugin `@steamicc/docusaurus-steami/greffon/blocs` in its `plugins`, and in its
  `package.json` the folder of its pages with blocks, `"steami": { "pagesBlocs": "docs/…" }`. The
  tools of `src/outils/blocs/` run from the root of the site: `generer.sh <interfaces>` makes
  `static/blocs/` again, `verifier.mjs` checks it against the pages. A block shown by `bloc` carries the
  class `steami-bloc`, for the rules of the site (margins, display).
- For the same programs in MakeCode: `node node_modules/@steamicc/docusaurus-steami/src/outils/makecode/generer.mjs`,
  from the root of the site, makes `static/blocs/makecode/` again (image, JavaScript and
  `manifeste.json`) from the examples of <https://makecode.steami.cc>; it needs `@playwright/test`
  and its Chromium. Without this folder, `blocs` shows Vittascience only. « Essayer sur la carte »
  compiles in a hidden frame, `compile.html` of the MakeCode site; the code blocks need
  `typescript` in `additionalLanguages` of Prism.
- For the code blocks of its pages, in `remarkPlugins` and in this order:
  `@steamicc/docusaurus-steami/remark/code-file` (fills a block marked `file=` with a fetched file;
  options `ligneVersion` and `conseil`), `…/remark/micropython-run` (gives a `python` block its bar;
  option `modulesParPrefixe` for a site that does not fetch `micropython-steami-lib`) and
  `…/remark/exemple-encadre`. Each reads the root of the site from the file it is given.
- For the alternative text of its Markdown images, `@steamicc/docusaurus-steami/remark/texte-images`
  in `remarkPlugins`: Docusaurus escapes this text once too often, and an apostrophe is written
  `&amp;#39;` in the page.
- For « Vérifier la pile radio » under the sketches that use Bluetooth: the plugin
  `@steamicc/docusaurus-steami/greffon/croquis-ble` in its `plugins`, and in its `prebuild`, after
  the sketches are fetched, `node node_modules/@steamicc/docusaurus-steami/src/outils/croquis-ble.mjs`,
  which writes `src/data/croquis-ble.json`.
- In its `prebuild`, run from the root of the site, the scripts of `src/outils/` that fetch what is
  pinned: `fetch-firmwares.sh` (`micropython.json`, `daplink.json`, `pile-radio.json`),
  `fetch-micropython-sample.sh` (`exemples-micropython-sample.json`) and
  `fetch-arduino-examples.sh [bibliotheque|sample]` (`exemples-arduino.json`,
  `exemples-arduino-sample.json`). Each checks the SHA-256 it is given and leaves the site as it was
  when something fails.
- Two checks, run from the root of the site: `node
node_modules/@steamicc/docusaurus-steami/src/outils/check-local-assets.mjs` (the images and media
  that the pages name exist under `static/`, are not ignored by Git, and have the extension of their
  content), and `node node_modules/@steamicc/docusaurus-steami/src/controles/site.mjs` (nothing
  in the sources that an isolated page would block, and `isolation.js` in place, before and after
  the build). The site sets the second in its `package.json`: `"steami": { "isolation": { "dossiers",
"permis", "conseil", "retrait" } }`, all optional (see the top of the file).
- For the radio listener, the plugin `@steamicc/docusaurus-steami/greffon/sonde-ecouteur` in its
  `plugins`: it reads the two probes the site has fetched (`kit-cyber/ecouteur` of each sample).
- For `tableau-jacdac`, the universal program of MakeCode at
  `static/blocs/makecode/pret/steami-explorer-les-modules-jacdac.hex`: installed on the board, when the
  reader asks for it, if none of its programs talks to the modules.
- For `tableau-jacdac/modules`, nothing: it is the display alone, for a page without Docusaurus. The
  page connects the board (`carte.connecter`), bundles React and the CSS module, and defines the
  `--ifm-*` colours that `styles.module.css` uses. `<ModulesJacdac textes={{ sansProgramme: '…' }} />`
  replaces the sentences that do not suit it. It reads the board only while it is mounted.
- The version of `@steamicc/board-connection`, a peer dependency: the page has a single board.

## Install « Simuler » in a site

1. `steami-recuperer-demo`, in the `prebuild` script: puts the page in `static/demo/<version>/` and
   the tool that reads a program in `.external/steami-demo/`. Ignore both in Git.
   `DEMO_ARCHIVE=<file>` tries a local archive.
2. Copy `node_modules/@steamicc/docusaurus-steami/src/service-worker/isolation.js` to
   `static/isolation.js`, and version it. The simulator needs an isolated page, so two HTTP headers
   that GitHub Pages cannot send: this service worker adds them. It must be served by the site
   itself, at its root.
3. In the remark plugin of the site that adds the bar to a `python` block, for the blocks marked
   `simuler consigne="…"`:

   ```js
   const {
     pourSimuler,
     refusSimuler,
     chargerLecture,
     direSimulation,
   } = require('@steamicc/docusaurus-steami/greffon/simuler');
   ```

   `refusSimuler(meta, { avecBarre })` says what is wrong with the mark, `chargerLecture(root)` gives
   `lireProgramme`, and `direSimulation({ consigne, code, fichiers, lireProgramme })` gives the text
   of the `simulation` attribute.

4. In the component of the bar:

   ```jsx
   import useSimuler, { fermerSimulation } from '@steamicc/docusaurus-steami/simuler';

   const { ouverte, bouton, panneau } = useSimuler({
     id,
     code,
     fichiers,
     simulation, // of the block
     version, // of demo.json
     classes, // { bouton, boutonSecondaire, details, detailsVide, messages }
     blocage,
     occupee,
     connectee, // of the real board, if the block can use one
   });
   ```

   The element that holds the whole block has `data-simuler={id}`, and its first child is the bar.
   `blocage()` gives `'carte'` when a board is connected (the first click reloads the page, which
   would cut it), `'occupee'` during an install, `null` otherwise. Call `fermerSimulation()` before
   using the real board.

5. In a Playwright test, on the built site: `essayerDemos({ test, expect, blocs, scenarios })`, from
   `@steamicc/docusaurus-steami/essais`, tries each program as a reader does (see
   `src/essais/index.mjs`).

## Retirer l'isolation

**Never delete nor move `static/isolation.js` in a site**: the browsers that have it would keep it,
and the whole site would stay isolated for them. To remove it:

1. Replace it with `service-worker/isolation-retrait-1`: the pages are no longer isolated, and the
   frames of the pages still open go on working. Remove the `simuler` marks in the same change.
2. A few weeks later, replace it with `service-worker/isolation-retrait-2`, and leave it there for
   ever: it uninstalls itself.
