#!/usr/bin/env bash
# Checks that the site serves the commit that was just deployed.
#
# GitHub Pages can report the success of a deployment and keep the previous content (#686): the
# build leaves the commit in commit.txt, and this script waits until the site gives it back.
#
# Usage: verifier-mise-en-ligne.sh <address of the site> <commit>
# Environment: ESSAIS and PAUSE, the number of tries and the seconds between two of them.
# Exit code: 0 when the site serves this commit, 1 otherwise.
set -uo pipefail

site=${1%/}
commit=$2
essais=${ESSAIS:-30}

for ((essai = 1; essai <= essais; essai++)); do
  [ "$essai" = 1 ] || sleep "${PAUSE:-10}"
  # Another address at each try, so that no cache answers.
  servi=$(curl -fsS --max-time 20 "$site/commit.txt?$commit-$essai-$RANDOM") || servi=
  if [ "$servi" = "$commit" ]; then
    echo "$site serves $commit."
    exit 0
  fi
  echo "Try $essai of $essais: $site serves '${servi:0:60}'."
done

echo "::error title=The site was not updated::$site does not serve $commit, although GitHub Pages reported a success. Deploy a newer commit of main: the same commit may be ignored again."
exit 1
