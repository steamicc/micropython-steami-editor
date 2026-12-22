# Glossary

Words that the code and its documentation use in one sense only.

- **Names of the board**: what the board knows, whatever checks the programs: the names of Python on it, its modules and
  what they hold. One module says it, `apps/editor/src/reference/nomsDeLaCarte.mjs`; everything else asks it.
- **State of a module**: how much of it is known. _Complete_: all its names. _Partial_: a list that may miss some.
  _Present_: it is there, without a list; nothing is ever reported in it.
- **Checker**: what reads a program and says where it is wrong. Pyright today, behind an adapter.
- **Finding**: what a checker says, in our own words: a kind, a place, a name. Not yet what the student sees.
- **Mistake**: what the student sees, once MicroPython and our rules have decided: one at a time, with its sentence.
