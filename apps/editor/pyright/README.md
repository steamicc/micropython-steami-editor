# Checker of the programs

While one types, the editor asks Pyright where the mistakes of the program are
(`src/verification/pyright/`). MicroPython decides whether there is one. To put another checker in its
place: [`src/verification/CHECKER.md`](../src/verification/CHECKER.md).

- `pyright.worker.js`: [basedpyright](https://github.com/DetachHead/basedpyright) v1.40.2 for the
  browser. Its package comes from the work of the Micro:bit Educational Foundation on
  [Pyright](https://github.com/microbit-foundation/pyright), thanks to them.
- `micropython.json`: the [types of MicroPython](https://github.com/Josverl/micropython-stubs) for
  STM32, without their docstrings.

Both files are built, never edited. `./construire.sh` builds them again (Docker needed) and gives
the same bytes each time; `scripts/pyright.mjs` holds their sha256 and adds the types of our
library, made from its API.

`montage.config.cjs` takes away the types of desktop Python (3.2 MB compressed become 0.55 MB) and
replaces the texts by codes, which `src/verification/pyright/codes.mjs` reads, without a change in the
sources. `basedpyright-steami.patch` adds the one line that they miss: without it, a browser never
has the answer to `textDocument/diagnostic` (Node has it, so only the end-to-end tests see it). So
there is no fork to keep up to date.

For another version:

1. change `VERSION`, `COMMIT` and `PNPM` (the `packageManager` of their `package.json`), or the
   `TYPES`, in `construire.sh`;
2. run `./construire.sh` (without the patch, if the new version has its line), and put the new sha256 in `PYRIGHT`, in `scripts/pyright.mjs`;
3. run `npm test`, then, after a build, `npm run test:simulateur`: no example may be reported;
4. run `node apps/editor/scripts/controler-verificateur.mjs` from the root;
5. run the end-to-end tests.

basedpyright and the types of MicroPython are under the MIT licence, and some of what they include
under the Apache 2.0 and BSD ones: see `LICENSE` and `LICENSE-micropython-stubs`.
