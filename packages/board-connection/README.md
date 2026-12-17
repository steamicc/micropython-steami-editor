# @steamicc/board-connection

Talk to the [STeaMi](https://www.steami.cc/) board from a web page, over WebUSB: connection to its
DAPLink interface, serial port, MicroPython raw REPL, firmware install. Used by the
[STeaMi wiki](https://wiki.steami.cc) and the STeaMi MicroPython editor.

The modules come from the wiki and keep its French names, comments and messages: the user
interfaces that use them are in French.

## Modules

Each module is importable on its own (`@steamicc/board-connection/<module>`); the package root
re-exports all of them.

- `carte`: the shared connection to the board (WebUSB, DAP.js, serial reading, flashing).
- `carte-logique`: pure helpers for the connection (messages, board status, progress, line buffer).
- `daplink`: detection of the DAPLink version and of the update to offer.
- `resynchro`: recovery of a DAPLink that lost sync with the host.
- `repl`: the MicroPython raw REPL over the serial port.
- `deroulement`: the "try on the board" sequence for MicroPython (firmware check, install, run, stop).
- `micropython-logique`: pure decisions for MicroPython (firmware version, update texts).

DAP.js is not bundled: the page must serve `dap.umd.js` itself, by default at
`/vendor/dapjs-2.3.0/dap.umd.js`. Another URL can be given as the optional second argument of
`carte.connecter(id, urlDapjs)`.

## Board files

`creerRepl(...)` (module `repl`) also reads and writes the files of the board's `/flash` file
system, over the raw REPL. Paths must be absolute, under `/flash`, with segments made of
`[A-Za-z0-9_.-]` and no `..`; anything else is rejected with an `ErreurLecteur` before anything
is sent.

- `listerFichiers(dossier = '/flash')`: `[{ nom, taille, dossier }]`, sorted by name. It lists
  every name on the board, including ones the other functions refuse (spaces, accents).
- `lireFichier(chemin)`: the content as a `Uint8Array` (base64 transfer, in chunks).
- `ecrireFichier(chemin, contenu)`: `contenu` is a string (UTF-8) or bytes. The data goes into
  `<chemin>.steami-tmp` first; then the old file is renamed to `<chemin>.steami-bak`, the `.steami-tmp` takes its
  place and the `.steami-bak` is deleted (the FAT file system of `/flash` cannot rename onto an
  existing file). The board therefore never keeps a half-written file, and a full copy always
  exists. If the board is unplugged between the two renames, `<chemin>` is briefly missing and
  the next write restores `<chemin>.steami-bak` first. The old and new files exist together while
  writing, so a nearly full flash can refuse a file of the same size. A full flash gives an
  `ErreurLecteur` with `TEXTE_FLASH_PLEINE`. The parent folder must already exist. The working files use the reserved suffixes
  `.steami-tmp` and `.steami-bak`: paths ending with them are refused, and a `main.py.bak` of
  the user is never touched. Until the next write of that file, a board unplugged between the
  two renames has no `<chemin>` (only `<chemin>.steami-bak`).
- `supprimerFichier(chemin)`.
- `redemarrerLogiciel()`: Ctrl-B then Ctrl-D in the normal REPL, which runs `boot.py` and
  `main.py` again. Resolves to `true` as soon as the board announces the restart (`soft reboot`, printed before
  `main.py` runs) or the MicroPython banner comes back, `false` if neither arrives in time.
  Stop any running program first (`arreter()`).

## License

GPL-3.0-or-later.
