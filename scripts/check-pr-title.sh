#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Check a pull request title. Pull requests are squash-merged: the title
# becomes the header of the commit on main, and semantic-release reads it to
# decide the release.
#
# Usage: check-pr-title.sh <title>
#
# Rules (same as commitlint.config.js):
#   - type(scope): description
#   - type: a conventional type (list below);
#   - scope: optional, lowercase;
#   - no "!" after the type (no major release before 1.0.0);
#   - description: starts with a lowercase letter, no final period;
#   - one line of at most 100 characters.
#
# Exception: when PR_AUTHOR is dependabot[bot], a one-line "chore(deps): ..."
# title is valid as Dependabot writes it: chore never releases.
#
# Exit codes: 0 valid title, 1 invalid title (::error:: says why), 2 bad call.
set -euo pipefail

[ "$#" -eq 1 ] || { echo "Usage: check-pr-title.sh <title>" >&2; exit 2; }
title=$1
max=100
types='build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test'
example='feat(connection): add the raw REPL module'

fail() {
  echo "::error::Invalid pull request title « $title »: $1 Expected form: « $example »"
  exit 1
}

case "$title" in
  *$'\n'* | *$'\r'*) fail "it must hold on one line." ;;
esac
if [ "${PR_AUTHOR:-}" = "dependabot[bot]" ] && [[ "$title" == 'chore(deps): '[![:space:]]* ]]; then
  echo "Valid Dependabot pull request title (chore, no release): « $title »."
  exit 0
fi
[ "${#title}" -le "$max" ] || fail "${#title} characters, at most $max."
header_re="^($types)(\([a-z0-9][a-z0-9._/-]*\))?(!?): (.*)$"
[[ "$title" =~ $header_re ]] ||
  fail "it must start with « type: » or « type(scope): », type among ${types//|/, }, scope in lowercase."
[ -z "${BASH_REMATCH[3]}" ] ||
  fail "no « ! » after the type: no major release before 1.0.0."
description=${BASH_REMATCH[4]}
[[ "$description" =~ ^[a-z] ]] || fail "the description must start with a lowercase letter."
[[ "$description" == *. ]] && fail "no final period."
echo "Valid pull request title: « $title »."
