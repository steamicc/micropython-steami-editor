// Commit messages: `type(scope): lowercase description without a final period`.
// Pull requests are squash-merged, so the same rules apply to their title
// (.github/workflows/pr-title.yml, scripts/check-pr-title.sh).
module.exports = {
  extends: ['@commitlint/config-conventional'],
  parserPreset: {
    parserOpts: {
      issuePrefixes: ['#'],
    },
  },
  rules: {
    'header-max-length': [2, 'always', 100],
    'scope-enum': [
      2,
      'always',
      [
        // Packages and applications.
        'connection',
        'docusaurus',
        'editor',
        'partage',
        'simulator',
        // Areas of the repository.
        'ci',
        'deps',
        'docs',
        'readme',
        'release',
        'scripts',
        'tooling',
      ],
    ],
    'body-max-line-length': [1, 'always', 100],
  },
};
