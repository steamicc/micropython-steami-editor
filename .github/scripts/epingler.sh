#!/usr/bin/env bash
# What this repository does for each source of .github/epinglages.json, run by the pin
# bot (https://github.com/steamicc/epinglages) at the root of the repository:
#   epingler.sh check <source>  prints {"ancienne", "nouvelle"}, the pinned and the latest
#                               version, for the sources that are not plain releases;
#   epingler.sh pin <source>    writes the pin, or completes the one that the bot has written.
# The bot gives EPINGLAGE_FICHIER (the archive of the release, its sha256 checked) and
# EPINGLAGE_NOTE (a file whose text goes in the pull request).
# When pin fails, the source keeps its old version and an issue shows the output; the other
# sources go on.
#
# firmware, daplink and radio-stack are copies of the pins of steamicc/wiki_steami (main).
# example-pages is the wiki page of each example (apps/editor/scripts/pages-exemples.mjs):
# it changes with the examples, and with the pages of the two wikis.
set -euo pipefail

PINS=apps/editor/epinglage
UNREADABLE=unreadable # as the latest version: pin then fails, and its issue says why
SETTLED='1 hour ago' # the time for the wikis to put a page online

# Kept during a run of the bot: pin writes what check has read.
if [ -n "${RUNNER_TEMP:-}" ]; then
  WORK=$RUNNER_TEMP/epingler
  mkdir -p "$WORK"
else
  WORK=$(mktemp -d)
  trap 'rm -rf "$WORK"' EXIT
fi

usage() {
  echo "Usage: epingler.sh check|pin <source of .github/epinglages.json>" >&2
  exit 2
}

versions() { # <pinned> <latest>
  jq -n --arg a "$1" --arg n "$2" '{ancienne: $a, nouvelle: $n}'
}

# --- Pins of the wiki --------------------------------------------------------

# Sets the file of the wiki, ours, the key of the version and the reader of the build.
wiki_source() {
  case "$1" in
    firmware) wiki=micropython.json pin=firmware.json key=version reader=lireEpinglage ;;
    daplink) wiki=daplink.json pin=daplink.json key=release reader=lireEpinglageDaplink ;;
    radio-stack) wiki=pile-radio.json pin=pile-radio.json key=release reader=lireEpinglagePile ;;
    *) usage ;;
  esac
}

read_wiki() {
  [ -f "$WORK/$wiki" ] && return
  gh api -H 'Accept: application/vnd.github.raw+json' \
    "repos/steamicc/wiki_steami/contents/$wiki?ref=main" > "$WORK/$wiki.part"
  mv "$WORK/$wiki.part" "$WORK/$wiki"
}

check_wiki() {
  local pinned latest
  read_wiki
  pinned=$(jq -er ".$key" "$PINS/$pin")
  latest=$(jq -er ".$key" "$WORK/$wiki") || latest=$UNREADABLE
  if [ "$latest" = "$UNREADABLE" ]; then
    :
  elif [ "$1" = firmware ]; then
    # Never an older one.
    latest=$(printf '%s\n' "$pinned" "$latest" | sort -V | tail -n 1)
  elif [ "$latest" = "$pinned" ] && ! cmp -s "$WORK/$wiki" "$PINS/$pin"; then
    # Same release, other content: the version says so.
    latest+="+$(sha256sum "$WORK/$wiki" | cut -c1-8)"
  fi
  versions "$pinned" "$latest"
}

pin_wiki() {
  read_wiki
  FILE=$WORK/$wiki READER=$reader node --input-type=module <<'JS'
import { readFileSync } from 'node:fs';
const lecteurs = await import(`${process.cwd()}/apps/editor/scripts/telecharger-firmware.mjs`);
lecteurs[process.env.READER](JSON.parse(readFileSync(process.env.FILE, 'utf8')));
JS
  cp "$WORK/$wiki" "$PINS/$pin"
}

# --- Pages of the examples ---------------------------------------------------

# Only the folder that pages-exemples.mjs reads: the rest is heavy (images).
clone_pages() { # <repository> <folder of the clone> <folder to read>
  local dir=$WORK/$2 commit
  [ -d "$dir" ] && return
  commit=$(gh api "repos/$1/commits?until=$(date -u -d "$SETTLED" +%FT%TZ)&per_page=1" --jq '.[0].sha')
  rm -rf "$dir.part"
  git init --quiet "$dir.part"
  git -C "$dir.part" remote add origin "https://github.com/$1.git"
  git -C "$dir.part" sparse-checkout set "$3"
  git -C "$dir.part" fetch --quiet --depth 1 --filter=blob:none origin "$commit"
  git -C "$dir.part" -c advice.detachedHead=false checkout --quiet FETCH_HEAD
  mv "$dir.part" "$dir"
}

clone_wikis() {
  clone_pages steamicc/wiki_steami wiki docs/software
  clone_pages LabAixBidouille/wikilab lab site/docs/inovmicro-exao
}

write_pages() { # <archive of the examples> <output> [--verifier]
  node apps/editor/scripts/pages-exemples.mjs --archive "$1" --sortie "$2" "${@:3}" \
    --wiki "$WORK/wiki" --lab "$WORK/lab" >&2
}

# The archive of the pinned examples, in $archive.
pinned_archive() {
  local version sha256
  version=$(jq -er .version "$PINS/exemples.json")
  sha256=$(jq -er .sha256 "$PINS/exemples.json")
  archive=$WORK/exemples-$version.zip
  [ -f "$archive" ] || gh release download "$version" -R steamicc/micropython-steami-sample \
    -p "steami-micropython-exemples-$version.zip" -O "$archive" --clobber
  echo "$sha256  $archive" | sha256sum --check --quiet >&2
}

digest() { sha256sum "$1" | cut -c1-12; }

check_pages() {
  local latest=$UNREADABLE
  pinned_archive
  clone_wikis
  if write_pages "$archive" "$WORK/pages.json"; then latest=$(digest "$WORK/pages.json"); fi
  versions "$(digest "$PINS/pages-exemples.json")" "$latest"
}

# Asks every page, with its anchor: one that does not answer fails the command.
pin_pages() { # <archive of the examples>
  local new
  clone_wikis
  write_pages "$1" "$WORK/pages.json" --verifier
  new=$(jq -nr --slurpfile a "$PINS/pages-exemples.json" --slurpfile b "$WORK/pages.json" \
    '($b[0] | keys) - ($a[0] | keys) | map("`\(.)`") | join(", ")')
  cp "$WORK/pages.json" "$PINS/pages-exemples.json"
  [ -z "$new" ] || echo "New examples, whose titles can be checked (\`TITRES_PAR_ID\` in \`apps/editor/scripts/exemples.mjs\`): $new." >> "$EPINGLAGE_NOTE"
}

[ "$#" -eq 2 ] || usage
case "$1 $2" in
  'check example-pages') check_pages ;;
  'pin example-pages')
    pinned_archive
    pin_pages "$archive"
    ;;
  'pin examples')
    pin_pages "$EPINGLAGE_FICHIER"
    # The catalogue as the build makes it: refuses examples that need a newer firmware than the
    # pinned one. They are tried again at each run, until the wiki pins it.
    node apps/editor/scripts/bibliotheques.mjs
    node apps/editor/scripts/exemples.mjs
    ;;
  # The same reading as the build: refuses a release made for another version of the interface.
  'pin extensions') node apps/editor/scripts/extensions.mjs --verifier "$EPINGLAGE_FICHIER" ;;
  check\ *)
    wiki_source "$2"
    check_wiki "$2"
    ;;
  pin\ *)
    wiki_source "$2"
    pin_wiki
    # shellcheck disable=SC2016 # the backquotes are Markdown
    [ "$2" != firmware ] || echo 'If CI refuses a card of the reference, this firmware has changed a function that the card describes: correct `apps/editor/src/reference/phrases.mjs`.' >> "$EPINGLAGE_NOTE"
    ;;
  *) usage ;;
esac
