#!/usr/bin/env bash
# Builds the checker of the programs: basedpyright for the browser, with one line added
# (basedpyright-steami.patch), without the types of desktop Python and with codes for texts
# (montage.config.cjs), then the types of MicroPython (types-micropython.py). Writes beside this script pyright.worker.js,
# micropython.json, LICENSE and LICENSE-micropython-stubs; git shows whether they changed.
#   apps/editor/pyright/construire.sh
# Needs git, curl, Docker and the network. Another version: see README.md.
set -euo pipefail

VERSION=v1.40.2
COMMIT=344759687c2fff3bd0a7d6a83a9d1847f806b795
PNPM=11.21.0
IMAGE_NODE=node:24.20.0-bookworm-slim@sha256:ba849c60be29959425b8734d57b8b4b7d56f98edd9504c9af091d5281095a71e
IMAGE_PYTHON=python:3.14-slim-bookworm@sha256:4d84f2ac464feeb211ba2fdc3e8766446938404b01ab71b16171404119d20b85
# The types of MicroPython for STM32, and of its standard library: url, sha256.
TYPES=(
  https://files.pythonhosted.org/packages/54/ae/dbd86c4418473ed751405450a0be278ef35b5dc9b264cd732bf9a2ada0e1/micropython_stm32_stubs-1.29.0.post1-py2.py3-none-any.whl
  57ab8e4c2f9b5e1b77e6fad97ba25c6547a679a23c898d616c9a7f5b16dcb4eb
  https://files.pythonhosted.org/packages/3a/e6/3edc7601ecbfb1deaee29e7e8beadb7e2d4877b5ed4f71f0c6644bb7493d/micropython_stdlib_stubs-1.29.0.post2-py3-none-any.whl
  bdcd54d9896d8e1d455b3a99995d82a8399e1e2c9cb94eacabe278e5c2397783
)

ICI=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
TRAVAIL=$(mktemp -d)
trap 'rm -rf "${TRAVAIL:?}"' EXIT
mkdir "$TRAVAIL/types"

git clone --quiet --depth 1 --branch "$VERSION" https://github.com/DetachHead/basedpyright "$TRAVAIL/pyright"
if [ "$(git -C "$TRAVAIL/pyright" rev-parse HEAD)" != "$COMMIT" ]; then
  echo "$VERSION is not the commit $COMMIT" >&2
  exit 1
fi
git -C "$TRAVAIL/pyright" apply "$ICI/basedpyright-steami.patch"
# Their configuration reads this folder, which their release makes: no types of desktop Python.
mkdir -p "$TRAVAIL/pyright/docstubs"
cp "$ICI/montage.config.cjs" "$TRAVAIL/pyright/packages/browser-pyright/"

# $1: a network of Docker, $2: the image, $3: the folder; then the command.
dans_image() {
  docker run --rm --network "$1" --user "$(id -u):$(id -g)" --env HOME=/tmp --env CI=1 \
    --volume "$TRAVAIL:/travail" --workdir "/travail/$3" "$2" "${@:4}"
}
dans_image bridge "$IMAGE_NODE" pyright npx --yes "pnpm@$PNPM" install --frozen-lockfile --ignore-scripts
dans_image none "$IMAGE_NODE" pyright/packages/browser-pyright \
  node_modules/.bin/rspack build -c montage.config.cjs --mode production

for ((i = 0; i < ${#TYPES[@]}; i += 2)); do
  curl --fail --silent --show-error --location --output "$TRAVAIL/types/$i.whl" "${TYPES[i]}"
  echo "${TYPES[i + 1]}  $TRAVAIL/types/$i.whl" | sha256sum --check --quiet
done
cp "$ICI/types-micropython.py" "$TRAVAIL/"
dans_image none "$IMAGE_PYTHON" . python3 -I types-micropython.py types sortie

install -m 644 "$TRAVAIL/pyright/packages/browser-pyright/dist/pyright.worker.js" "$ICI/"
install -m 644 "$TRAVAIL/sortie/micropython.json" "$TRAVAIL/sortie/LICENSE-micropython-stubs" "$ICI/"
cat "$TRAVAIL/pyright/LICENSE.txt" "$TRAVAIL/pyright/packages/browser-pyright/licences.txt" >"$ICI/LICENSE"
sha256sum "$ICI"/{pyright.worker.js,micropython.json}
