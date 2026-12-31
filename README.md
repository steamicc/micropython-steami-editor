# micropython-steami-editor

MicroPython editor for the [STeaMi](https://www.steami.cc/) board, served at
<https://python.steami.cc>, and the packages it shares with the
[STeaMi wiki](https://wiki.steami.cc).

## Packages

| Package                                                     | Role                                                                                         |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [`@steamicc/board-connection`](packages/board-connection)   | Talk to the board over WebUSB: DAPLink, serial port, MicroPython raw REPL, firmware install. |
| [`@steamicc/docusaurus-steami`](packages/docusaurus-steami) | What the Docusaurus sites about the board share: the « Simuler » button.                     |
| [`@steamicc/partage`](packages/partage)                     | Encrypted short links to the projects of the editors, here and in MakeCode.                  |

## Development

Node.js 20.18 or later.

```bash
npm ci          # also installs the git hooks (husky)
npm test        # node --test on packages/**/*.test.mjs
npm run lint
pipx run ruff==0.17.6 check .   # the Python scripts
npm run format:check
```

The end-to-end tests of the editor run on the built site, with a simulated board. CI runs them in
Chromium, in Firefox and in WebKit, the engine of Safari, each in four parts (jobs `e2e`; the job
`ci-ok`, the required check, waits for them all):

```bash
npx playwright install chromium firefox webkit      # once; WebKit may ask for --with-deps
npm run test:e2e -w apps/editor                     # Chromium
E2E_NAVIGATEUR=firefox npm run test:e2e -w apps/editor
E2E_NAVIGATEUR=webkit npm run test:e2e -w apps/editor
```

A pull request that cannot change the editor (documentation, other workflows, image and scripts of
the sharing service, components of the wikis) goes without them: `apps/editor/scripts/tri-e2e.mjs`
lists these paths, and any other path runs the tests. On `main`, they always run.

In CI, a part that no longer moves is cut after 15 minutes (`globalTimeout`). Each minute, its log
gives the tests under way and the free memory (`apps/editor/scripts/suivi-e2e.mjs`): the last of
these lines says where it stopped.

Firefox and Safari have no WebUSB: the simulated board adds it, so that the rest of the page is
tested there too, and the tests "without WebUSB" of `carte.spec.mjs` show the page as it really is
in these browsers. What the browsers do differently (clipboard, names of the downloads) is in
`apps/editor/e2e/navigateurs.mjs`.

`npm run dev -w apps/editor` and `npm run build -w apps/editor` first download the MicroPython
firmware pinned in `apps/editor/epinglage/firmware.json` from the
[`micropython-steami-lib`](https://github.com/steamicc/micropython-steami-lib) release, check its
sha256 and put it in `apps/editor/public/firmware/` (not versioned). They do the same with the
examples pinned in `apps/editor/epinglage/exemples.json`, built into `apps/editor/public/exemples/`,
and with the extensions of the simulator pinned in `apps/editor/epinglage/extensions.json`, put in
`apps/editor/public/extensions/`.

With `TELECHARGEMENTS=<folder>`, what these scripts download is kept in this folder and used again,
for example by several worktrees. The CI keeps such a folder from one run to the next, so that a bad
moment of GitHub does not make it fail.

## Sharing service

[`apps/partage`](apps/partage) is the small service that keeps the encrypted copies of the projects
shared by short link (`partage.steami.cc`). It is delivered as a container image, not published by
a release: see its README.

## The site

The editor (`apps/editor`) is a static site served by GitHub Pages at <https://python.steami.cc>
(the custom domain is set in the repository's Pages settings; `apps/editor/public/CNAME` only
records it, since GitHub ignores that file for a site published by Actions). To run it locally:

```bash
npm ci
npm run dev -w apps/editor      # development server
npm run build -w apps/editor    # production build in apps/editor/dist
```

- **Pins**: `.github/workflows/epinglages.yml` keeps the files of `apps/editor/epinglage/` up to date
  (except `partage.json`), every hour, in one pull request merged once `ci-ok`, `check-commit-messages` and `pr-title` are green
  ([how it works](https://github.com/steamicc/epinglages)). The firmware, DAPLink and the radio stack
  follow the pins of [`wiki_steami`](https://github.com/steamicc/wiki_steami); the examples and the
  extensions, their releases; the pages of the examples, the two wikis. A version that breaks the CI
  is held by an issue `epinglage-bloque`: correct this repository, then close the issue. When a new
  firmware changes a function that the reference describes, correct
  `apps/editor/src/reference/phrases.mjs`. The label `garder-ouverte` keeps the pull request open.
- **Firmware**: the MicroPython firmware offered by the editor is a pinned release of
  [`micropython-steami-lib`](https://github.com/steamicc/micropython-steami-lib), named in
  `apps/editor/epinglage/firmware.json` (version and sha256). It is downloaded and checked at
  each dev or build run, never committed.
- **Examples**: the "Exemples" tab shows a pinned release of
  [`micropython-steami-sample`](https://github.com/steamicc/micropython-steami-sample), named in
  `apps/editor/epinglage/exemples.json` (version and sha256), with the wiki page of each example from
  `pages-exemples.json` beside it. `apps/editor/scripts/exemples.mjs` builds the catalogue at each
  dev or build run, and fails when an example needs a firmware newer than the pinned one.
  The pull request that pins new examples lists them: check their titles, and correct the vague ones
  in the table `TITRES_PAR_ID` of `exemples.mjs`.
  The entries, the groups and the order of the list come from `classement.json`, in the same
  release: to move an example, change that file in the sample.
- **Simulator**: the panel « Simulateur » runs the program without a board. `apps/editor/scripts/simulateur.mjs` puts in
  `apps/editor/public/simulateur/` MicroPython for the browser (built by `apps/editor/moteur/construire.sh`,
  with floats in single precision as on the board) and the Python sources of the pinned release of
  `micropython-steami-lib`, with a closed list of changes. It fails when the library no longer looks
  as the list expects. `SIMULATEUR_LIB=<zip>` gives local sources for a trial; it is refused when
  `CI` is set.
  `npm run test:simulateur` runs programs on them, in the simulated board of
  `apps/editor/src/simulateur/`. It needs that folder, which must be built again after each change
  in `src/simulateur/python/`. The same engine also checks the programs while they are typed
  (`apps/editor/src/verification/`), and `test:simulateur` checks that it reports none of the
  examples and drivers.
  A name that nothing gives is found by `apps/editor/src/reference/nomsInconnus.mjs`. After a
  build, `node apps/editor/scripts/comparer-ruff.mjs` puts typing mistakes in the examples and
  lists those that Ruff sees and the editor does not. It needs `ruff`, and is not part of CI.
  The simulator can be shown without the editor: `src/simulateur/liens.test.mjs` lists the few files
  that it takes from the rest of `src/`, and what the editor gives it (the neighbours, the reading of
  a program).
  After a build, `npm run essai:simulateur` runs each example that only uses simulated functions
  from start to end: its scenario in `apps/editor/scenarios/` presses the buttons, sets the
  sensors, adds the virtual devices (an extension, below) and says what the console, the LED and the
  screen must show. It counts the others by missing function, or by the Jacdac module that nobody
  simulates. Each example that runs needs a scenario; one that is worth playing without its module
  says so (`sans`). Run it when the pinned examples or the simulator change.
  `.github/workflows/essai-simulateur.yml` runs it every Monday, without blocking anything: a red
  run says that an example which ran no longer does.
- **Demo for the wiki**: `npm run build:demo -w apps/editor` builds in `apps/editor/dist-demo/` the
  page that the wiki shows in a frame for a reader without a board: the simulated board, the engine,
  and nothing else of the editor (`apps/editor/demo/`). It works from any address. The page around
  it, of the same site and isolated, gives it a program: the messages are in `demo/messages.mjs`. The
  board is sized from the width, and the wiki sets the height of the frame, border included:

  | Width of the frame | Without sensor | With one sensor | The same, with text |
  | ------------------ | -------------- | --------------- | ------------------- |
  | less than 480 px   | 570 px         | 625 px          | 680 px, 735 px      |
  | 480 px and more    | 470 px         | 470 px          | 470 px, 470 px      |

  Each other sensor asks for 60 px more on a narrow frame. In a frame that is too low, only the text
  is out of view, and the page scrolls. `e2e/demo.spec.mjs` plays the wiki around the page.

- **Archive of the demo**: `npm run archive:demo -w apps/editor` writes
  `apps/editor/dist-demo/steami-demo.zip`, what the wiki takes of a release: `demo/` (the page and the
  engine, to serve at any address), `outils/lecture.mjs` (for Node, in one file:
  `lireProgramme([{ nom, contenu }])` gives what a program uses, to send with it), the licences, and
  `SHA256SUMS`. It holds neither version nor date, and the same sources give the same bytes: when the
  `SHA256SUMS` of two releases are the same, nothing has changed. To try it, after
  `npm run build -w apps/editor` for the examples:

  ```sh
  npm run archive:demo -w apps/editor
  E2E_NAVIGATEUR=webkit npm run test:demo -w apps/editor # or chromium, firefox
  ```

  `DEMO_ARCHIVE=<zip>` tries another one, that of a release for example. `release.yml` attaches the
  archive to each `editor-vX.Y.Z` release as `steami-demo-X.Y.Z.zip`, once tried in the three
  browsers. If it fails, or if GitHub refuses the file, the editor is released and deployed without
  it, and the run has a warning. When GitHub refuses the file, semantic-release leaves a draft:
  `.github/scripts/publier-release-editeur.sh` publishes it. If GitHub refuses that too, run the
  failed job again once it answers: it publishes the draft, then deploys.

- **Extensions of the simulator**: the devices of « Appareils voisins » and those of « Modules Jacdac »
  that are not in kit A come from a pinned release of
  [`steami-simulator-extensions`](https://github.com/steamicc/steami-simulator-extensions), named in
  `apps/editor/epinglage/extensions.json` (version and sha256). `apps/editor/scripts/extensions.mjs`
  puts them in `apps/editor/public/extensions/` at each dev or build run, and fails when they were
  made for a version of the interface that is not one of those of
  `apps/editor/src/simulateur/extensions/harnais.js`. `EXTENSIONS_LOCALES=<folder or zip>` gives a
  local clone of that repository, or an archive that it built, for a trial; it is refused when `CI`
  is set.
  One that brings Jacdac modules (`branchements`) and names their Python classes in `utile.classes`
  of `catalogue.json` is plugged alone for a program that takes one of them from `jacdac`; the
  program waits for it 3 s at most (`extensions/duSite.mjs`).
  A pupil may also add an extension from the repository of its author (GitHub, GitLab, the forge of
  the French ministry, Codeberg) or from a file. All of them run in a closed room, without access to
  the page, to the projects nor to the network (`extensions/piece.js`), and the page checks all that
  comes out of it (`extensions/controle.mjs`). A change of the interface goes in both repositories:
  `contrat.essai.mjs` here fails when the editor lacks something of `interface.json` there, or has
  more in the same version.
- **Isolation**: GitHub Pages cannot send the headers that the simulator needs, so a service worker
  (`apps/editor/public/isolation.js`) adds them to the pages and the workers of the site. The first
  visit loads the page twice. It also stays in your browser for `localhost` and the port.
- **Withdrawing the isolation**, if it breaks the site: never delete `isolation.js`, the browsers
  that have it would keep it. In one pull request, then one deployment:
  1. copy `apps/editor/src/simulateur/retraitIsolation.js` over `apps/editor/public/isolation.js`:
     it unregisters itself;
  2. in `apps/editor/src/main.jsx`, mount the application without `isolerPage()`, which would
     register it again and reload the page at each visit;
  3. remove `apps/editor/e2e/isolation.spec.mjs`, which expects the isolation.

  A browser gets the new file on its next visit, which still goes through the old one; the visit
  after that is free of it. Allow 10 minutes for the caches of GitHub Pages. Keep the file online
  for good: a browser may come back months later.

- **DAP.js**: the WebUSB DAPLink library is vendored in `apps/editor/public/vendor/` (see License).
- **Deployment**: `.github/workflows/deploy.yml` builds and publishes the site. It runs after each
  new `editor-vX.Y.Z`, `board-connection-vX.Y.Z` or `partage-vX.Y.Z` release (dispatched by `release.yml`, once per
  run even when both are released), never on a plain push, or by hand from the Actions tab
  (workflow "Deploy", run on `main` or on an `editor-v*` tag). The site bundles the workspace copy of
  `@steamicc/board-connection`, so a package release must redeploy it. With a new editor tag the
  workflow runs on that tag; with only a new package tag it runs on `main`, because the
  `github-pages` environment accepts only `main` and `editor-v*` tags. It always builds the commit
  it runs on, then checks that the site serves it (<https://python.steami.cc/commit.txt>): GitHub
  Pages can ignore a second deployment of the same commit and still report success.
- **When to deploy**: outside class hours, for a deployment by hand and for a merge that releases
  the editor or the package. A deployment replaces the hashed bundles of `assets/`, and GitHub
  Pages lets browsers cache `index.html` for 10 minutes: a browser that still holds the previous
  `index.html` can show a blank page for up to 10 minutes.

## Contributing

- One issue, one branch `<type>/<kebab-case>`, one pull request that references the issue.
- Commits and pull request titles: Conventional Commits in English, lowercase description without
  a final period, for example `feat(connection): add the raw REPL module`. No `!` and no
  `BREAKING CHANGE` before 1.0.0.
- Pull requests are squash-merged once the `ci-ok`, `check-commit-messages` and `pr-title` checks are green.

## Releases

The repository has one release line per released folder, each with its own tag series and its own
semantic-release configuration (`.releaserc.json` in the folder, extending
[`semantic-release-monorepo`](https://github.com/pmowrer/semantic-release-monorepo)). Each merge on
`main` runs them one after the other, and each one only looks at the commits that touch its folder.
`feat` gives a minor version, `fix`, `perf` and `refactor` a patch.

| Folder                       | Tags                       | Publication                                                                                                                    |
| ---------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `packages/board-connection`  | `board-connection-vX.Y.Z`  | `@steamicc/board-connection` on npm through npm trusted publishing (GitHub Actions OIDC, no stored npm token), with provenance |
| `packages/docusaurus-steami` | `docusaurus-steami-vX.Y.Z` | `@steamicc/docusaurus-steami` on npm, in the same way                                                                          |
| `packages/partage`           | `partage-vX.Y.Z`           | `@steamicc/partage` on npm, in the same way                                                                                    |
| `apps/editor`                | `editor-vX.Y.Z`            | GitHub release only, with `steami-demo-X.Y.Z.zip`: the site is private and never published on npm                              |

Starting points: semantic-release needs a previous tag, otherwise the first release would be 1.0.0.
The tag `board-connection-v0.2.0` sits on the commit of the former tag `v0.2.0` and continues the
package series; the old tags `v0.0.0`, `v0.1.0` and `v0.2.0` stay as history. Never delete the
starting tags. For a new package, publish an empty `0.0.0` by hand, declare `release.yml` as its
trusted publisher on npm, push `<name>-v0.0.0`, then add its folder to the loop of `release.yml`.
The versions stay below 1.0.0 for now.

## License

GPL-3.0-or-later.

`apps/editor/public/vendor/dap.umd.js` is an unmodified copy of
[DAP.js](https://github.com/ARMmbed/dapjs) 2.3.0, under the MIT license
(`apps/editor/public/vendor/LICENSE-dapjs`).

The simulator serves [MicroPython](https://github.com/micropython/micropython) and its `asyncio` and
`uasyncio` modules (`asyncio/core.py` is changed by `apps/editor/scripts/simulateur.mjs`), under the
MIT license. The engine also holds parts of others (re1.5, uzlib, micropython-lib, Emscripten, musl):
their notices are in `apps/editor/moteur/NOTICES.txt`.

`apps/editor/src/simulateur/extensions/servicesJacdac.json` holds the names, the numbers, the formats
and the first values of the services of [Jacdac](https://github.com/microsoft/jacdac), under the MIT
license (`apps/editor/public/vendor/LICENSE-jacdac`). `apps/editor/scripts/servicesJacdac.mjs`
writes it.
