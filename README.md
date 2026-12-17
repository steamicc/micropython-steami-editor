# micropython-steami-editor

MicroPython editor for the [STeaMi](https://www.steami.cc/) board, to be served at
`python.steami.cc`, and the packages it shares with the [STeaMi wiki](https://wiki.steami.cc).

## Packages

| Package                                                   | Role                                                                                         |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [`@steamicc/board-connection`](packages/board-connection) | Talk to the board over WebUSB: DAPLink, serial port, MicroPython raw REPL, firmware install. |

## Development

Node.js 20.18 or later.

```bash
npm ci          # also installs the git hooks (husky)
npm test        # node --test on packages/**/*.test.mjs
npm run lint
npm run format:check
```

## Contributing

- One issue, one branch `<type>/<kebab-case>`, one pull request that references the issue.
- Commits and pull request titles: Conventional Commits in English, lowercase description without
  a final period, for example `feat(connection): add the raw REPL module`. No `!` and no
  `BREAKING CHANGE` before 1.0.0.
- Pull requests are squash-merged once the `ci` and `pr-title` checks are green.

## Releases

Each merge on `main` runs semantic-release: `feat` gives a minor version, `fix`, `perf` and
`refactor` a patch. The release publishes `@steamicc/board-connection` on npm through npm trusted
publishing (GitHub Actions OIDC, no stored npm token) with a provenance attestation.

The tag `v0.0.0` on the tooling commit is the starting point of semantic-release: without any
previous tag, it would make the first release 1.0.0. Never delete it. The versions stay below
1.0.0 for now.

## License

GPL-3.0-or-later.
