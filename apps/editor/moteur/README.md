# Engine of the simulator

`micropython.mjs` and `micropython.wasm` are MicroPython v1.29.0 built for the browser (port
`webassembly`), with floats in single precision: the firmware of the board has them so, and
`0.1 + 0.2` prints `0.3` on both. The npm packages of MicroPython are in double precision.

Both files are built, never edited. `./construire.sh` builds them again (Docker needed) and gives
the same bytes each time; `scripts/simulateur.mjs` holds their sha256. `micropython-steami.patch`
adds the variant `steami`, which is `pyscript` with single precision, and lets the port build that
way.

When the pinned firmware moves to another version of MicroPython:

1. change `VERSION` and `COMMIT` in `construire.sh`, and `IMAGE` if the new version asks for it;
2. run `./construire.sh`; adapt the patch if it no longer applies;
3. put the new sha256 in `MOTEUR`, in `scripts/simulateur.mjs`, with the asyncio of that version
   (`VERSION_MICROPYTHON`, `ASYNCIO`);
4. review `NOTICES.txt`: `LDFLAGS=-Wl,-Map=/src/link.map`, given to the second `make`, lists what is
   linked, and `build-steami/**/*.P` the files of `lib/` that are included;
5. run `npm run test:simulateur` and, after a build, `npm run essai:simulateur`.

MicroPython is under the MIT licence: see `LICENSE`. The parts of others that are built into it
have their notices in `NOTICES.txt`.
