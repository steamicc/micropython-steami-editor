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
