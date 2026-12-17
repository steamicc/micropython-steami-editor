module.exports = {
  pattern: '^(main)$|^(feat|fix|docs|tooling|ci|test|style|chore|refactor)/([a-z0-9]+-)*[a-z0-9]+$',
  errorMsg:
    'Branch names must look like <type>/<kebab-case> with type among feat, fix, docs, tooling, ci, test, style, chore, refactor. Rename the branch with `git branch -m <current-name> <new-name>`.',
};
