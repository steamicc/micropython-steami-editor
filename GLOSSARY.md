# Glossary

Words that the code and its documentation use in one sense only.

- **Names of the board**: what the board knows, whatever checks the programs: the names of Python on it, its modules and
  what they hold. One module says it, `apps/editor/src/reference/nomsDeLaCarte.mjs`; everything else asks it.
- **State of a module**: how much of it is known. _Complete_: all its names. _Partial_: a list that may miss some.
  _Present_: it is there; the checker takes any name in it.
- **Checker**: what reads a program and says where it is wrong. Pyright today, behind an adapter.
- **Finding**: what a checker says, in our own words: a kind, a place, a name. Not yet what the student sees.
- **Mistake**: what the student sees, once MicroPython and our rules have decided: one at a time, with its sentence. An
  unknown name is one, when MicroPython takes the program. `apps/editor/src/verification/controle.mjs` gives it complete.
- **Explanation**: what the console says of the error of a run: a general one at once, then a precise one when the checker
  or the unknown names know better (`apps/editor/src/erreurs/precision.mjs`).
- **Unknown name**: a name that nothing gives, neither the program, nor its project, nor the board, surely enough to
  tell the student. One module says it, `apps/editor/src/nomsInconnus/nomsInconnus.mjs`, from the findings of the checker
  or from the error of a run.
- **Advice** (_conseil_): what to write instead of an unknown name, or what to do about it.
- **Said** (_dit_): what the package `@steamicc/board-connection` has to tell about the board, as a code and its data,
  without the sentence. `apps/editor/src/carte/phrases.mjs` writes it. Not the reason (_raison_) of an error: its cause,
  to act on it.
- **Mirror** (_miroir_): while presenting, the simulator runs what the board runs. A run, a send, a stop and an answer that
  the board has taken go to both; when the board restarts, the simulator stops and waits for the next run. The console
  stays that of the board. One module says it, `apps/editor/src/simulateur/miroir.mjs`.
- **Extension**: the code, one file, that brings a device to the simulated board: from the site, from the repository of its
  author or from a file. It runs in a closed room and only has what `interface.json` of
  `steami-simulator-extensions` says.
- **Device** (_appareil_): what an extension runs beside the simulated board, with its panel and its connections. One
  module leads them, `apps/editor/src/simulateur/appareils.mjs`. Not the `appareils` of a Jacdac module: how many
  identifiers it has on the bus.
- **Connection** (_branchement_): what ties a device to the board, `radio` or `jacdac`; the extension names those that it
  asks for.
- **Jacdac module**: what is plugged on the Jacdac line of the board; never a module of Python. Those of kit A are in the
  engine; the others (_externes_) are brought by a device and kept by the page,
  `apps/editor/src/simulateur/modulesExternes.mjs`.
- **Exchange** (_échange_): on an I2C bus, from its start to its stop; on the Jacdac line, a question and its reply, a
  write and its acknowledge, a command, or an event with its repeats; on the SPI bus of the connector, what goes both
  ways while the selection is low. The same shape, measured on the board or simulated
  (`apps/editor/src/bus/phrases.mjs`).
- **Selection** (_sélection_): on the SPI bus, the wire that the program holds low while it talks to a module, on P16
  here; an address does not name the module, as it does in I2C. Without it seen low, an exchange is one transfer: what
  the clock carries until it stays still, whether or not other exchanges of the same capture have their selection
  (`apps/editor/src/bus/spi.mjs`).
- **Sent** and **received** (_envoyé_, _reçu_): on the SPI bus, a byte goes from the board to the module on MOSI while
  another one comes back on MISO, at the same time. An exchange has as many of one as of the other.
- **Frame** (_trame_): on the Jacdac line, the bytes between two breaks, with the identifier of a module and a CRC. One or
  two make an exchange; one that holds several packets may be in several (`apps/editor/src/bus/jacdac.mjs`).
- **Background** (_fond_): the Jacdac frames that are no exchange of the board, as the announces and the broadcasts.
- **Message** (_message_): on the serial line, up to its end of line. The same shape as an exchange, read by
  `apps/editor/src/bus/serie.mjs`.
