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

## License

GPL-3.0-or-later.
