# Changing the checker

The checker finds the unknown names and says where a program is badly written. Today it is [basedpyright](../../pyright/README.md), built by us. It is in maintenance mode since November 2026, so it may have to be replaced. This page says what another one has to do.

It does not decide whether a program is right: MicroPython does ([`trancher.mjs`](trancher.mjs)). It does not write the sentences either: they are ours ([`traduire.mjs`](traduire.mjs)).

## What to write

One module, the adapter. It exports:

```js
export function demarrer({ types, surPanne }) {
  return { preparer, analyser, arreter };
}
export const poids = 436_000; // compressed bytes to download, without the types
```

- `types`: the names of the board, `{ path: text }`. They are standard `.pyi` files in `/typeshed/stdlib/`, which take the place of those of Python. `VERSIONS` does not list the modules of the board: a checker that reads it needs a longer one.
- `preparer()`: a promise, the checker is ready.
- `analyser({ nom, contenu, fichiers })`: a promise of the findings in the file `nom`, or null when it cannot say. `fichiers` are the files of the project.
- `surPanne()`: to be called when the checker breaks. It is then started again.

Delays, restarts and slow computers are not its business: [`moteurDeVerification.mjs`](moteurDeVerification.mjs) takes care of them.

A finding is `{ sorte, de, a, nom }`. [`constats.mjs`](constats.mjs) lists the kinds, and says how exact the place must be. When in doubt, answer `autre`: the student then gets the general message, on the line that MicroPython gives.

## How to change it

1. Write the adapter in a folder next to [`pyright/`](pyright/).
2. Try it: `node apps/editor/scripts/controler-verificateur.mjs --adaptateur <module>`, after a build. It lists what is wrong.
3. Choose it in [`nouveauVerificateur.mjs`](nouveauVerificateur.mjs), and in [`banc.mjs`](banc.mjs) for the tests.
4. Run the tests, unit and browser ones.
5. Remove `pyright/`, `apps/editor/pyright/` and `scripts/pyright.mjs`. The types of MicroPython come from the last one: keep that part.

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

The programs of others come from six public repositories, at a fixed commit. [`programmes-exterieurs.json`](../../scripts/programmes-exterieurs.json) gives the reason for each file that is rightly reported.

One more condition, by hand: an answer in less than 2 seconds on a Raspberry Pi 3.

## Tried in December 2026

Two other checkers were put behind this interface, with adapters of about 100 to 250 lines. Nothing else had to change in the editor.

|                                    | basedpyright, today | Pyright of the micro:bit | ty 1.5.0         |
| ---------------------------------- | ------------------- | ------------------------ | ---------------- |
| Our examples reported (346)        | 0                   | 0                        | 0                |
| Programs of others reported (1010) | 0                   | 0                        | 0                |
| Mistakes of writing seen (140)     | 138                 | 138                      | 139              |
| Well explained (140)               | 140                 | 134                      | 123              |
| Misspelt names seen (300)          | 263                 | 252 to 257               | 261              |
| Compressed, with the types         | 646 kB              | 436 kB                   | not measured     |
| An answer, half of the time        | 13 ms               | 270 ms                   | 65 ms, a program |

- **[Pyright of the micro:bit](https://github.com/microbit-foundation/pyright)** reaches the conditions. It is an older Pyright, which sends its answers without being asked: hence its delay, and a count that changes a little from one run to the next.
- **[ty](https://github.com/astral-sh/ty)** was run as a program of the computer, not in a browser. 15 of its 17 bad explanations come from tabs mixed with spaces, which it does not name: its adapter would have to look for them. It has to give an official and light enough package for the browser first.
- **Not tried**: [Pyrefly](https://github.com/facebook/pyrefly), and the Pyright of Microsoft, built the way `apps/editor/pyright/` builds basedpyright.
