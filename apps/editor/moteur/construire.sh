#!/usr/bin/env bash
# Builds the engine of the simulator: MicroPython for the browser, floats in single
# precision as on the board (micropython-steami.patch). Writes micropython.mjs and
# micropython.wasm beside this script; git shows whether they changed.
#   apps/editor/moteur/construire.sh
# Needs git, Docker and the network (sources and image); the build itself has none.
# Another version of MicroPython: see README.md.
set -euo pipefail

VERSION=v1.29.0
COMMIT=0fd6c573ea815774668bbb16b8e197c8822368b2
IMAGE=emscripten/emsdk:4.0.10@sha256:90b757eb11fa9a0e3ce4d2d9f76d932a56018e4accc37b5a28b2783751e60eb7

ICI=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
SOURCES=$(mktemp -d)
trap 'rm -rf "${SOURCES:?}"' EXIT

git clone --quiet --depth 1 --branch "$VERSION" https://github.com/micropython/micropython "$SOURCES"
if [ "$(git -C "$SOURCES" rev-parse HEAD)" != "$COMMIT" ]; then
  echo "$VERSION is not the commit $COMMIT" >&2
  exit 1
fi
# Shown by sys.version: the date of the commit, so that each build gives the same bytes.
DATE=$(git -C "$SOURCES" log -1 --format=%ct)
git -C "$SOURCES" submodule update --quiet --init --depth 1 lib/micropython-lib
git -C "$SOURCES" apply "$ICI/micropython-steami.patch"

# $1: folder of the sources, then the command.
dans_image() {
  docker run --rm --network none --user "$(id -u):$(id -g)" --env HOME=/tmp \
    --env "SOURCE_DATE_EPOCH=$DATE" --volume "$SOURCES:/src" --workdir "/src/$1" "$IMAGE" "${@:2}"
}
dans_image mpy-cross make -j"$(nproc)"
dans_image ports/webassembly make VARIANT=steami -j"$(nproc)"

install -m 644 "$SOURCES"/ports/webassembly/build-steami/micropython.{mjs,wasm} "$ICI/"
sha256sum "$ICI"/micropython.{mjs,wasm}
