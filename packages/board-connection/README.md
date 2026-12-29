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
- `etapes-daplink`: the steps of the guided DAPLink update (the browser cannot flash it), as
  pieces of text (`{ texte }`, `{ fort }`, `{ code }`, `{ lien, texte }`) that each host renders;
  host words in `etapesDaplink(libelles)`: `telecharger`, `derniereEtape`, `depannage`.
- `erreurs`: what a Python error means, for a beginner: a title and some advice, with the line of
  the program (see below).
- `historique`, `bloc`: a line `>>>` for the reader: the lines typed before (↑ and ↓), the
  indentation of a block (pure functions, no field).
- `courbes`: the numbers that a program prints, kept over time (`creerCourbes`), with `courbes-lignes`
  (what is a number to plot: `temp: 21.5`, `0.1, 0.2`, `Température : 21.5 °C`, or a table
  `temps_s;temperature_c` and its rows), `courbes-trace` (window, scale, polylines), `courbes-figures` (what to show of a graph) and
  `courbes-csv`.
- `jacdac-lien`, `jacdac-modules`: the Jacdac modules plugged on the board, while its program runs
  (see below); `jacdac-services`, `jacdac-trames` and `jacdac-textes` read the frames.
- `telechargement`: gives a file made in the page to the browser.
- `traceback`: reads a MicroPython traceback (type, message, file and line of the program).
- `dits`: what each message says, as a code and its data, and its French sentence (see below).
- `resynchro`: recovery of a DAPLink that lost sync with the host.
- `repl`: the MicroPython raw REPL over the serial port.
- `deroulement`: the "try on the board" sequence for MicroPython (firmware check, install, run, stop),
  and the same start for another work on the board (see below).
- `dependances`: installs the libraries a program needs in `/flash/lib` (see below).
- `micropython-logique`: pure decisions for MicroPython (firmware version, update texts).
- `pile-radio`, `pile-radio-operateur`, `pile-radio-logique`: the radio stack check and install
  (see below).

DAP.js is not bundled: the page must serve `dap.umd.js` itself, by default at
`/vendor/dapjs-2.3.0/dap.umd.js`. Another URL can be given as the optional second argument of
`carte.connecter(id, urlDapjs)`. It is not loaded when the page already has the global `DAPjs`.

By default, `connecter` takes the only board already allowed for the site, or opens the browser's window.
A page with its own choice of the board, or that connects again without a click, gives the USB device:
`carte.connecter(id, undefined, { choisir: async () => device })`.

`connecter` also reads the serial port, for the console. DAPLink gives each character once: another
program that reads the serial port of the computer would miss some. A component that shows nothing of
it passes `{ serie: false }`: the port is then read only once another component listens to it
(`ecouterSerie`) or sends a program.

`redemarrer` resolves to `true` when the DAPLink says that it reset the board, and to `false`
otherwise: before the 2026-11-25 release, it cannot.

## Python errors

```js
import { creerExplications } from '@steamicc/board-connection/erreurs';

const { erreurExpliquee } = creerExplications();
erreurExpliquee({ traceback, lancement: { fichiers: ['main.py'], enMemoire: true } });
// { titre: 'Division par zéro', conseil: 'Vérifier que…', type, lien: { fichier: 'main.py', ligne: 3 } }
```

It gives `null` when there is nothing to explain: no error, or a program that was stopped. `lien` is
`null` when the error is not in a file of the program. The sentences suit any page; a host with its
own words (names of buttons, another language) gives `creerExplications()` an object with the keys of
`TEXTES_ERREURS`.

## Reason codes

A French text says what went wrong; a code beside it says which case it is. Act on the code, never on
the words of the text, which may change.

- `carte.etat.raison`, beside `carte.etat.erreur` (`null` together);
- `raison` of an `ErreurLecteur`, and `raisonErreur(err)` (module `carte-logique`) for any error;
- `essayer(...)` gives `{ fin, raison }`: `raison` comes with `fin: 'erreur'` only, the other ends say
  their cause themselves. `carte.etat.raison` has the detail for `connexion`, and for
  `installation` when the flash itself failed (`null` when MicroPython stays silent after it);
- the same for `verifier(...)` of the radio stack.

| Code                           | Cause                                                       |
| ------------------------------ | ----------------------------------------------------------- |
| `aucun-choix`                  | No board chosen in the browser's window.                    |
| `usb-interdit`                 | The page is in a frame where USB is forbidden.              |
| `acces-refuse`                 | The system refuses the access (Linux: the udev rule).       |
| `deja-utilisee`                | Another tab or program holds the board.                     |
| `sans-carte`, `debranchee`     | No board connected, board unplugged.                        |
| `transfert`                    | A USB transfer failed: unplugged, or held by another tab.   |
| `flash-en-cours`               | A program or a firmware is being written.                   |
| `dapjs-introuvable`            | DAP.js could not be loaded.                                 |
| `daplink-decale`               | The DAPLink does not answer in order.                       |
| `telechargement`, `empreinte`  | A file could not be downloaded, or is not the expected one. |
| `sans-reponse`                 | MicroPython does not answer.                                |
| `flash-pleine`, `disque-plein` | `/flash`, or the RAM disk of the extra files, is full.      |
| `epinglage-illisible`          | The pinned versions could not be read.                      |
| `autre`                        | Anything else.                                              |

The radio stack sequence adds `carte-perdue` (the board left before `DELETE`: the radio stack is
untouched), `connexion` and `echec-operateur` (the board could not be connected, or the operator not
written: see `carte.etat.raison`), `micropython-occupe`, `operateur-muet`, `installation-interrompue`
(after `DELETE`: the stack may be erased) and `installation-ratee` (the FUS or the read-back says so).

The same unplugged board can give `debranchee`, `sans-carte`, `transfert` or, in the radio stack
sequence, `carte-perdue`: it depends on which command notices first. Treat them alike, and look at
`carte.etat.connectee`.

## Message codes

Beside each French sentence about the connection, a run, and the files of the board, a "dit" says what it
says: `{ code, donnees }`. A
host can then write its own sentence, in its words or in another language, instead of changing the
French one. One code per sentence. It is not the reason code above: a reason says the cause, to act on
it, and several sentences share it.

| The sentence                        | What it says                             |
| ----------------------------------- | ---------------------------------------- |
| `carte.etat.erreur`                 | `carte.etat.erreurDite`                  |
| `session.etat.message`, `.erreur`   | `session.etat.messageDit`, `.erreurDite` |
| `messageSession(etat)`              | `ditDeSession(etat)`                     |
| `erreurCarteAffichee(...)`          | `ditDeLaCarte(...)`                      |
| `err.message` of an `ErreurLecteur` | `err.dit`                                |
| `messageFrancais(err, etape)`       | `ditDe(err, etape)`                      |

`null` means that there is no sentence, or that the host wrote it. When a host puts its own `message` or
`erreur` in the session (`changer`, `retenir`, `terminer`), the "dit" of the former one is
erased.

A host that throws its own `ErreurLecteur(message, raison, dit)` may give the third one. Without a "dit":
the radio stack and the steps of the DAPLink, whose words are given by the host, and the box that
offers to install MicroPython, which gets its data (`version`, `raison`, `autreCause`).
`preparation-carte` is in no state: it is the sentence of `affichageProgression` while its `valeur` is
`null`.

The module `dits` has `texteDe(dit)`, the French sentence, `CODES_DITS`, the list of the codes, and
`pourMicropython(dit)`: some sentences of the connection are written for the Arduino pages, and have
another version for the MicroPython button (`donnees.micropython`).

| Codes                                                                                                                                                                                            | Data                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- |
| `etape-preparation`, `etape-connexion`, `etape-arret`, `etape-verification`, `etape-sondage`, `etape-diagnostic`, `etape-installation`, `etape-redemarrage`, `etape-fichiers`, `etape-programme` | none                               |
| `etape-dependances`                                                                                                                                                                              | `bibliotheques`: names, maybe none |
| `programme-termine`, `programme-fin-perdue`, `programme-erreur`, `programme-arrete`, `essai-annule`, `deconnectee`, `daplink-reporte`, `daplink-etapes`                                          | none                               |
| `aucun-choix`, `usb-interdit`, `acces-refuse`, `deja-utilisee`, `sans-carte`, `debranchee`, `debranchee-usb`, `transfert`, `flash-en-cours`, `dapjs-introuvable`, `daplink-decale`               | none                               |
| `echec`                                                                                                                                                                                          | `etape`, `brut`                    |
| `carte-perdue`, `carte-prise`, `carte-occupee`, `reset`, `apres-installation`, `epinglage-illisible`                                                                                             | none                               |
| `telechargement-micropython`, `flash-pleine`, `preparation-carte`                                                                                                                                | none                               |
| `introuvable-micropython`                                                                                                                                                                        | `statut`: of HTTP                  |
| `telechargement-bibliotheque`                                                                                                                                                                    | `bibliotheque`                     |
| `empreinte-bibliotheque`                                                                                                                                                                         | `bibliotheque`, `nom`              |
| `bibliotheques-incompatibles`                                                                                                                                                                    | `une`, `autre`, `nom`              |
| `disque-plein`                                                                                                                                                                                   | `action`, `nom`, `taille` (kB)     |
| `fichier-absent`, `est-un-dossier`                                                                                                                                                               | `action`, `nom`                    |
| `commande-refusee`                                                                                                                                                                               | `action`, `nom`, `brut`            |
| `reponse-perdue`                                                                                                                                                                                 | `action`, `nom`                    |
| `chemin-refuse`, `nom-refuse`, `nom-refuse-ram`                                                                                                                                                  | `nom`                              |
| `sans-reponse`                                                                                                                                                                                   | `attente`                          |
| `reponse-inattendue`                                                                                                                                                                             | `quoi`, and `octet` for `octet`    |

`action`, `attente`, `quoi` and `etape` are keys, to be translated: `ACTIONS`, `ATTENTES`, `REPONSES` and
`Object.keys(ECHECS)` list them. `brut` is the text of a tool, as it is. `nom` is the name or the path of
a file; an `action` on no file has none (`monter-ram`, `lire-bibliotheques`, `lire-version`,
`lire-revision`).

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
  `ErreurLecteur` with `TEXTE_FLASH_PLEINE`. The parent folder must already exist, except
  `/flash/lib`, created when missing. The working files use the reserved suffixes
  `.steami-tmp` and `.steami-bak`: paths ending with them are refused, and a `main.py.bak` of
  the user is never touched. Until the next write of that file, a board unplugged between the
  two renames has no `<chemin>` (only `<chemin>.steami-bak`).
  An optional third argument `{ libre }` is a function called before each command: once it returns
  `false` (another action took the board), nothing more is sent, cleanup included, and the promise
  rejects with `ArretDemande`. The next write of the same file clears the working files.
- `empreintesLib(noms)`: the sha256 of files of `/flash/lib`, computed on the board in one command:
  `{ [nom]: sha256 | null }`, `null` for a missing file.
- `supprimerFichier(chemin)`.
- `redemarrerLogiciel()`: Ctrl-B then Ctrl-D in the normal REPL, which runs `boot.py` and
  `main.py` again. Resolves to `true` as soon as the board announces the restart (`soft reboot`, printed before
  `main.py` runs) or the MicroPython banner comes back, `false` if neither arrives in time.
  Stop any running program first (`arreter()`).

## Libraries of a program

`essayer({ id, code, dependances }, deps)` installs the libraries of a program in `/flash/lib`
before it runs, like `mpremote mip install`. The host gives their files and their expected sha256:

```js
const dependances = [
  {
    nom: 'jacdac',
    fichiers: [{ nom: 'jacdac.mpy', sha256: '…', lire: async () => bytes /* Uint8Array */ }],
  },
];
```

Only the missing or different files are downloaded (`lire()`) and written, after the firmware check
and before the extra files. All of them are downloaded and checked before the first write: offline,
or with a wrong sha256, nothing is written and the program does not run. The stage `dependances`
(« Installation de jacdac… ») only shows when there is something to install; it can be stopped, and
the next run writes what is missing. Nothing else in `/flash` is touched. Another action may take the
board during the download (`deps.pileOccupee()` or `carte.etat.occupee`): the run then ends with
`{ fin: 'prise' }` and `TEXTE_CARTE_PRISE`, and sends nothing more.

`dependances` may also be an async function that resolves to this array (or `null`). It is called
once, when the board is connected and before anything is sent to it: the host can read an index then,
without delaying the choice of the USB board, which must follow the click. If it rejects, the run
ends and nothing is sent; the message of an error named `ErreurLecteur` is shown as it is. The host sets the
time limit of its own requests.

`installerDependances(repl, dependances, { surEtape, surEcriture, continuer, libre })` (module `dependances`) does the
same alone and resolves to `'a-jour'`, `'installees'` or `'arrete'`.

## Another work on the board

`essayer(...)` takes the board in hand, then runs a program. `travaillerSurCarte(options, deps, travail)`
takes it in hand the same way (connection, running program stopped, MicroPython looked for and
installed if needed, reset, libraries), then does the work of the host, which finds the board at rest:

```js
const travail = async ({ repl, changer, stoppe, libre, finirPrise }) => {
  changer({ etape: 'programme' });
  for (const { chemin, contenu } of fichiers) {
    if (stoppe()) return { fin: 'arrete' };
    if (!libre()) return finirPrise();
    await repl.ecrireFichier(chemin, contenu, { libre });
  }
  changer({ etape: 'fini', message: 'Fichiers envoyés.' });
  return { fin: 'envoyes' };
};
const resultat = await travaillerSurCarte({ id: 'page#1' }, deps, travail);
```

It resolves to what `travail` gives, or to `{ fin, raison }` when the board could not be taken, with
the ends of `essayer`. One action at a time, as for a run. Options, besides `id`, `confirmation` and
`dependances` of `essayer`:

- `installer: false`: for a work that any MicroPython can do. It is never installed and its version is
  not read; a board where MicroPython is not found ends with `{ fin: 'muette' }`, with no text: the host says it;
- `debut`: given to `session.commencer(id, debut)`, for a host with its own session;
- `surDebut(jeton)`: called once the action has really started (it may be refused before, or wait for
  its confirmation).

`travail` receives `{ repl, jeton, changer, remplace, stoppe, libre, finirPrise, installees }`.
`changer(part)` updates the state shown. Nothing may be sent any more once `stoppe()` is true (the Stop
button, or another action: `remplace()`). When `libre()` is false, another action of the page holds the
board: `return finirPrise()`. `installees` is true when libraries were just written. An error it throws
is shown, except after a stop. `finirProgramme({ erreur, arrete }, changer)` shows the end of a program
it followed, as `essayer` does.

`lancerProgramme({ code, fichiers, avant }, deps, outils)` is the work of `essayer`: a host that has
something to do on the board just before the program gives it as `avant()`. If it resolves to
`{ erreur, arrete }`, the program is not run and this is its end.

## Memory of the board

`carte.accederMemoire(fn)` reads and writes the memory of the board through the debug port, while its
program runs. The MakeCode editor exchanges Jacdac frames with the program this way:

```js
const [mot] = await carte.accederMemoire(({ lire }) => lire(0x2002fffc, 1));
await carte.accederMemoire(({ ecrire }) => ecrire(adresse, new Uint32Array([0, 1])));
```

`lire(adresse, nombre)` gives a `Uint32Array` and `ecrire(adresse, mots)` takes one; an address is a
multiple of 4. `fn` holds the USB port, and the serial port waits for it: keep it short. The call rejects
without a board, during a download, or when an exchange fails; the next call opens the debug port again.
The program may have restarted between two calls: check what is read.

## Jacdac modules

A program that uses Jacdac leaves the frames of the line in a buffer of its memory. The link reads
them, and the table keeps the modules and their last values:

```js
import { carte } from '@steamicc/board-connection/carte';
import { creerLienJacdac } from '@steamicc/board-connection/jacdac-lien';
import { creerModulesJacdac } from '@steamicc/board-connection/jacdac-modules';

const table = creerModulesJacdac();
const lien = creerLienJacdac({
  acceder: carte.accederMemoire,
  surTrame: table.trame,
  surDepart: table.repartir, // table.vider: another board
  surEtat: (actif) => {}, // frames come, or no more
});
table.abonner(() => console.log(table.modules, table.muet));
lien.demarrer(); // then arreter(): it shares the USB port with the console
```

A module is `{ id, court, services }`, a service `{ index, classe, nom, valeur, evenement }`. `valeur`
is `null` as long as the program neither reads nor drives the service; else it is
`{ texte, couleurs? }`, with the colours of the LEDs for a LED module and for a strip. `muet` is true when
the program has read modules and asks them nothing for ten seconds: it waits, or was stopped by Ctrl-C,
after which frames still come. MicroPython has this buffer
from the release of the firmware that holds the base of `jacdac`, and MakeCode since its Jacdac
blocks. The frame it finds first may be old: the link leaves out what waited in the queue.

## Radio stack

The radio stack (BLE firmware of the STM32WB55 coprocessor) is checked and installed through the
DapLink-EasyFlash operator program, flashed on the board and driven over the serial port.

- `pile-radio-logique`: pure decoding of the operator replies, FUS and stack decisions.
- `pile-radio-operateur`: the operator client (`VERSION`, `STATUS`, `DELETE`, `UPGRADE`, `START`).
- `pile-radio`: the whole sequence. `creerParcoursPile()` returns an observable session with
  `etat`, `abonner(fn)`, `verifier(id, deps)`, `confirmer(choix)` (or `repondre(choix)`),
  `annuler()` and `oublierErreur()`; each host creates its own. The module also exports
  `ETAT_INITIAL_PILE`, `estOccupee(etat)` (`estOccupeePile` at the package root), `DELAIS_PILE`,
  `lirePileEpinglee(json)`, `textesPile(libelles)`, `LIBELLES_PILE` and `TEXTES_PILE`.

`verifier(id, deps)` takes:

- `carte`: the shared connection (`carte` module);
- `urls`: `operateur`, `installation`, `index`, `daplink`, and optionally `dapjs`;
- optional: `recuperer` (fetch), `attendre(ms)`, `creerOperateur`, `empreinte(bytes)` (sha256),
  `delais`, `microPythonOccupe()`, `forcer` (offer the install even when up to date);
- `libelles`: the host's words in the texts: `action` (button that runs the check again),
  `renvoi` (where the DapLink-EasyFlash procedure is), `site`, `televerser`, `programme`,
  `outil` (what installs the radio stack, « ce bouton » by default). A
  missing key keeps its neutral default (`LIBELLES_PILE`);
- `automatique` (default `false`): the host already got the user's confirmation for a whole series
  of boards, so neither question (check, then "Installer la pile radio") is asked.

Safety rules kept from the wiki: nothing reaches the board before the confirmation; reads in the
order `VERSION`, double `STATUS`, `VERSION`; `START` on every end until `DELETE` is sent; the
install needs the pinned DAPLink; the install `.hex` is downloaded and its sha256 checked before
`DELETE`; after `DELETE`, no cancel and no automatic retry; a silent `UPGRADE` (10 s) goes on to the
wait and the read-back, which decides.

## License

GPL-3.0-or-later.
