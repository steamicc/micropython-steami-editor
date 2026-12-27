#!/bin/bash
# Récupère les programmes MicroPython du wiki : l'archive
# steami-micropython-exemples-<version>.zip de la release épinglée de
# micropython-steami-sample (exemples-micropython-sample.json : version +
# sha256). Elle contient examples/<page>/<exemple>/ (main.py et modules .py) et
# un SHA256SUMS à la racine. Pas de clone git : le résultat est installé dans
# .external/micropython-steami-sample/ (examples/<page>/<exemple>/main.py), où
# remark/code-file (@steamicc/docusaurus-steami) les inclut par file=.
#
# L'archive est traitée comme non fiable. Dans l'ordre : téléchargement, contrôle
# du sha256 épinglé, refus des chemins absolus, des « .. » et des liens
# symboliques, extraction dans un dossier de préparation de .external/ (même
# système de fichiers que la cible), vérification de SHA256SUMS
# (sha256sum -c), puis installation de la cible par renommage : l'ancienne cible
# part dans le dossier de préparation (supprimé à la sortie).
#
# Deux exécutions simultanées sont sérialisées par un verrou flock sur
# .external/.verrou-programmes-micropython-sample (600 s au plus,
# ATTENTE_VERROU_PROGRAMMES_MICROPYTHON pour changer ce délai). Sans flock
# (macOS), un avertissement est affiché et le script continue sans verrou.
#
# Rien n'est téléchargé quand la cible porte déjà l'empreinte de l'archive
# épinglée (.sha256, écrit à l'extraction) ; ce contrôle a lieu une fois le
# verrou pris. FORCER_PROGRAMMES_MICROPYTHON=1 force le téléchargement.

set -euo pipefail

REPO="steamicc/micropython-steami-sample"
PIN="exemples-micropython-sample.json"
DEST=".external/micropython-steami-sample"
LOCK=".external/.verrou-programmes-micropython-sample"

if [ ! -f "$PIN" ]; then
  echo "Erreur : $PIN absent (épinglage de la release de ${REPO})" >&2
  exit 1
fi
VERSION=$(node -p "require('./$PIN').version")
SHA256=$(node -p "require('./$PIN').sha256")
ZIP="steami-micropython-exemples-${VERSION}.zip"
URL="https://github.com/${REPO}/releases/download/${VERSION}/${ZIP}"

ATTENTE="${ATTENTE_VERROU_PROGRAMMES_MICROPYTHON:-600}"

mkdir -p .external

# Verrou : une seule exécution à la fois installe la cible.
if command -v flock >/dev/null 2>&1; then
  exec 9>"$LOCK"
  if ! flock -n 9; then
    echo "Une autre exécution de fetch-micropython-sample.sh est en cours : attente de sa fin (${ATTENTE} s au plus)..."
    if ! flock -w "$ATTENTE" 9; then
      echo "Erreur : le verrou $LOCK est toujours pris après ${ATTENTE} s, abandon" >&2
      exit 1
    fi
  fi
else
  echo "Attention : flock introuvable, exécution sans verrou (deux exécutions simultanées peuvent se gêner)" >&2
fi

if [ "${FORCER_PROGRAMMES_MICROPYTHON:-0}" != "1" ] \
  && [ -f "$DEST/.sha256" ] && [ "$(cat "$DEST/.sha256")" = "$SHA256" ] \
  && [ -d "$DEST/examples" ]; then
  echo "Programmes MicroPython ${VERSION} déjà présents dans $DEST (FORCER_PROGRAMMES_MICROPYTHON=1 pour les retélécharger)"
  exit 0
fi

TMP=$(mktemp -d .external/.fetch-XXXXXX)
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/dl" "$TMP/out"

echo "Téléchargement de l'archive des programmes MicroPython ${VERSION}..."
if ! curl -fL --retry 3 --retry-all-errors --silent --show-error -o "$TMP/dl/$ZIP" "$URL"; then
  echo "Erreur : archive introuvable (${URL}). Vérifier le réseau (github.com) et la version épinglée dans ${PIN}" >&2
  exit 1
fi

if ! (cd "$TMP/dl" && echo "${SHA256}  ${ZIP}" | sha256sum -c --status -); then
  echo "Erreur : sha256 de l'archive des programmes différent de celui épinglé dans ${PIN}" >&2
  exit 1
fi

LISTE=$(unzip -Z1 "$TMP/dl/$ZIP")
if grep -qE '(^/|(^|/)\.\.(/|$))' <<<"$LISTE"; then
  echo "Erreur : l'archive contient des chemins hors du dossier d'extraction" >&2
  exit 1
fi
unzip -q "$TMP/dl/$ZIP" -d "$TMP/out"
if [ -n "$(find "$TMP/out" -type l)" ]; then
  echo "Erreur : l'archive contient des liens symboliques" >&2
  exit 1
fi

[ -f "$TMP/out/SHA256SUMS" ] || { echo "Erreur : SHA256SUMS absent de l'archive" >&2; exit 1; }
if ! (cd "$TMP/out" && sha256sum -c --quiet SHA256SUMS >/dev/null 2>&1); then
  echo "Erreur : SHA256SUMS ne correspond pas au contenu de l'archive" >&2
  exit 1
fi
if [ -z "$(find "$TMP/out/examples" -mindepth 3 -maxdepth 3 -name main.py -type f 2>/dev/null | head -n 1)" ]; then
  echo "Erreur : l'archive ne contient aucun examples/<page>/<exemple>/main.py" >&2
  exit 1
fi
# Empreinte de l'archive vérifiée : permet de sauter le téléchargement la fois suivante.
printf '%s\n' "$SHA256" > "$TMP/out/.sha256"

# Échange par renommage : l'ancienne cible part dans $TMP, puis la nouvelle prend
# sa place. Si la cible existe encore à ce moment (exécution concurrente sans
# verrou), échec plutôt qu'un « mv » qui déplacerait « out » à l'intérieur.
if [ -e "$DEST" ] || [ -L "$DEST" ]; then mv "$DEST" "$TMP/old-dest"; fi
if [ -e "$DEST" ] || [ -L "$DEST" ]; then
  echo "Erreur : $DEST a été recréé pendant l'installation (autre exécution en cours ?)" >&2
  exit 1
fi
if mv --version >/dev/null 2>&1; then
  mv -T "$TMP/out" "$DEST"
else
  mv "$TMP/out" "$DEST"
fi
echo "Programmes MicroPython ${VERSION} prêts dans $DEST"
