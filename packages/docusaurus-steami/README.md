# @steamicc/docusaurus-steami

What the [Docusaurus](https://docusaurus.io) sites about the [STeaMi](https://www.steami.cc/) board
share: the [STeaMi wiki](https://wiki.steami.cc) and the wiki of the
[LAB](https://wiki.labaixbidouille.com). Today, the « Simuler » button: the program of a code block
runs in a simulated board, in the page, for a reader without a board.

The names, comments and sentences are in French, as the sites are.

The package is published as it is written, JSX and CSS modules included. Docusaurus compiles the
packages whose name contains `docusaurus`: do not rename it.

## What the site keeps

- `demo.json`, `{ "version": "X.Y.Z", "sha256": "…" }`: the pinned release `editor-vX.Y.Z` of this
  repository, whose archive `steami-demo-X.Y.Z.zip` holds the page of the simulated board.
- `static/isolation.js`: a copy of `service-worker/isolation` (see below).
- Its programs, their instructions, and the test scenarios.
- The bar of buttons around a program, with its styles.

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
