# Changing the checker

The checker finds the unknown names and says where a program is badly written. Today it is [basedpyright](../../pyright/README.md), built by us. It is in maintenance mode since November 2026, so it may have to be replaced. This page says what another one has to do.

It does not decide whether a program is right: MicroPython does ([`trancher.mjs`](trancher.mjs)). It does not write the sentences either: they are ours ([`traduire.mjs`](traduire.mjs)).

## What to write

One module, the adapter: the function `demarrer`. The script below also reads `poids` from it.

```js
export function demarrer({ types, surPanne }) {
  return { preparer, analyser, arreter };
}
export const poids = 436_000; // compressed bytes to download, without the types
```

- `types`: the names of the board, `{ path: text }`. They are standard `.pyi` files in `/typeshed/stdlib/`, which take the place of those of Python. `VERSIONS` does not list the modules of the board: a checker that reads it needs a longer one.
- `preparer()`: a promise, the checker is ready.
- `analyser({ nom, contenu, fichiers })`: a promise of the findings in the file `nom`, or null when it cannot say. `fichiers` are the files of the project.
- `arreter()`: ends the checker, and its workers.
- `surPanne()`: to be called when the checker breaks. It is then started again, or given up when it breaks too often.

The script and the tests run in Node, the editor in a browser. A checker in a worker takes the way to create it as an option, as [`pyright/adaptateur.mjs`](pyright/adaptateur.mjs) does: `demarrer: adaptateurPyright({ creerWorker })`. [`banc.mjs`](banc.mjs) shows the `creerWorker` of Node: it runs the file of a browser, through [`cale.cjs`](cale.cjs). The module given to the script then exports the `demarrer` made for Node.

Delays, restarts and slow computers are not its business: [`moteurDeVerification.mjs`](moteurDeVerification.mjs) takes care of them.

A finding is `{ sorte, de, a, nom }`. [`constats.mjs`](constats.mjs) lists the kinds, and says how exact the place must be. When in doubt, answer `autre`: the student then gets the general message, on the line that MicroPython gives.

## How to change it

1. Write the adapter in a folder next to [`pyright/`](pyright/).
2. Try it: `node apps/editor/scripts/controler-verificateur.mjs --adaptateur <module>`, after a build. It lists what is wrong, and compares with the current checker: keep that one until the end.
3. Put its files in `public/` during the build, as [`scripts/pyright.mjs`](../../scripts/pyright.mjs) does.
4. Choose it in [`nouveauVerificateur.mjs`](nouveauVerificateur.mjs), and in [`banc.mjs`](banc.mjs) (`dansNode`) for the tests.
5. Run `npm test`, `npm run test:simulateur` (the examples and the drivers) and the browser tests.
6. Then remove Pyright: `pyright/` here, the worker in `apps/editor/pyright/` and its build. **Keep the types of MicroPython**: `apps/editor/pyright/micropython.json`, its part of `construire.sh`, and what `scripts/pyright.mjs` does to make `types.json`. The control script names the files of Pyright: change them there.

## What it has to reach

The script checks these, against the current checker:

| Condition                                           | Limit         |
| --------------------------------------------------- | ------------- |
| Our examples reported                               | 0             |
| Programs of others reported, without a known reason | 0             |
| Mistakes of writing seen                            | as many       |
| Mistakes of writing well explained                  | 95 % of today |
| Misspelt names seen                                 | 95 % of today |
| Size, compressed, with the types                    | 1 MB          |
| The slowest answer, on your computer                | 2 s           |

The programs of others come from six public repositories, at a fixed commit. [`programmes-exterieurs.json`](../../scripts/programmes-exterieurs.json) gives the reason for the files that are rightly reported: 211 today. In them, only the names that it lists, or that the current checker reports, may be reported.

One more condition, by hand: an answer in less than 2 seconds on a Raspberry Pi 3. The page gives up after that, and for good after two slow answers.

## Tried in December 2026

Two other checkers were put behind this interface, with adapters of about 100 to 200 lines. Nothing else had to change in the editor.

|                                   | basedpyright, today | Pyright of the micro:bit | ty 1.5.0     |
| --------------------------------- | ------------------- | ------------------------ | ------------ |
| Our examples reported (346)       | 0                   | 0                        | 0            |
| Of others, no known reason (1010) | 0                   | 0                        | 0            |
| Mistakes of writing seen (140)    | 138                 | 138                      | 139          |
| Well explained (140)              | 140                 | 134                      | 123          |
| Misspelt names seen (300)         | 263                 | 252 to 257               | 261          |
| Compressed, with the types        | 646 kB              | 436 kB                   | not measured |
| An answer, half of the time       | 19 ms               | 130 to 270 ms            | 66 ms        |

- **[Pyright of the micro:bit](https://github.com/microbit-foundation/pyright)** reaches the conditions, close to the limit for the names (250); it was not tried on a Raspberry Pi. It is an older Pyright, which sends its answers without being asked: hence its delay, and a count that changes a little from one run to the next.
- **[ty](https://github.com/astral-sh/ty)** was run as a program of the computer, not in a browser. 15 of its 17 bad explanations come from tabs mixed with spaces, which it does not name: its adapter would have to look for them. It has to give an official and light enough package for the browser first.
- **Not tried**: [Pyrefly](https://github.com/facebook/pyrefly), and the Pyright of Microsoft, built the way `apps/editor/pyright/` builds basedpyright.
