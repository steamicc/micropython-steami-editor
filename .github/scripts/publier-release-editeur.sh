#!/usr/bin/env bash
# Publishes the editor release of HEAD when it was left a draft, without its missing file.
#
# @semantic-release/github creates a draft, sends the archive of the demo, then publishes. When
# GitHub refuses the file, the tag is there but the release stays a draft and semantic-release
# fails: without this script, the site would not be deployed because of a file for the wiki.
#
# Usage: publier-release-editeur.sh <exit code of semantic-release>, in the clone.
# Environment: GH_TOKEN or GITHUB_TOKEN, the token of the App; GITHUB_REPOSITORY.
# Exit code: 0 when the release of HEAD is published in the end, otherwise the one given.
set -uo pipefail

code=$1
depot="repos/$GITHUB_REPOSITORY/releases"

git fetch --tags --quiet origin || true
tag=$(git tag --points-at HEAD --list 'editor-v*' | head -n 1)
[ -n "$tag" ] || exit "$code"

for essai in 1 2 3; do
  [ "$essai" = 1 ] || sleep "${PAUSE:-10}"
  release=$(gh api "$depot?per_page=100" |
    jq -c --arg tag "$tag" 'map(select(.tag_name == $tag)) | first // empty') || continue
  [ -n "$release" ] || continue
  if [ "$(jq .draft <<<"$release")" = false ]; then
    echo "$tag is published."
    exit 0
  fi
  # Started, never finished: such a file could not be taken away from a published release.
  for fichier in $(jq '.assets[] | select(.state != "uploaded") | .id' <<<"$release"); do
    gh api -X DELETE "$depot/assets/$fichier" || continue 2
  done
  if gh api -X PATCH "$depot/$(jq .id <<<"$release")" -F draft=false -f make_latest=true >/dev/null; then
    echo "::warning title=Release published after a failure::$tag was left a draft: GitHub probably refused the archive of the demo. It is now published, and the site is deployed."
    exit 0
  fi
done

echo "::warning::$tag has no published release: publish its draft by hand, if there is one."
exit "$code"
