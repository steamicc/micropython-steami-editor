#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# steami-recuperer-demo : à lancer à la racine du site, avant son build.
#
# Récupère la carte simulée du bouton « Simuler » : l'archive steami-demo-<version>.zip de la
# release editor-v<version> de micropython-steami-editor, épinglée dans demo.json (version +
# sha256). Elle va dans deux dossiers, remplacés en entier à chaque changement :
#
#   static/demo/<version>/     la page affichée dans un cadre, son moteur et ses licences, servis
#                              tels quels ; la version dans l'adresse évite de mélanger deux démos.
#                              Tirets et non points (0-92-0) : « npm run serve » ne trouve pas un
#                              dossier dont le nom ressemble à celui d'un fichier
#   .external/steami-demo/     outils/lecture.mjs, que lit greffon/simuler.cjs, et SHA256SUMS ;
#                              hors du site publié
#
# L'archive est traitée comme non fiable : sha256 épinglé, refus des chemins hors du dossier et des
# liens symboliques, SHA256SUMS, puis échange par renommage. L'empreinte (.sha256) est installée en dernier : rien n'est téléchargé quand elle est
# celle de l'archive voulue. FORCER_DEMO=1 force le téléchargement.
#
# DEMO_ARCHIVE=<chemin d'un zip> : prendre une archive locale au lieu de celle de la release, pour
# essayer une version de l'éditeur qui n'est pas publiée. Refusé en CI.

set -euo pipefail

REPO="steamicc/micropython-steami-editor"
PIN="demo.json"
SERVIS="static/demo"
OUTILS=".external/steami-demo"
LOCK=".external/.verrou-demo"

if [ ! -f "$PIN" ]; then
  echo "Erreur : $PIN absent (épinglage de la carte simulée de ${REPO})" >&2
  exit 1
fi
VERSION=$(node -p "require('./$PIN').version")
SHA256=$(node -p "require('./$PIN').sha256")
if ! [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$SHA256" =~ ^[0-9a-f]{64}$ ]]; then
  echo "Erreur : $PIN mal formé (version X.Y.Z et sha256 attendus)" >&2
  exit 1
fi

DOSSIER="$SERVIS/${VERSION//./-}"

LOCALE="${DEMO_ARCHIVE:-}"
if [ -n "$LOCALE" ]; then
  if [ -n "${CI:-}" ]; then
    echo "Erreur : DEMO_ARCHIVE sert aux essais en local, elle est refusée en CI" >&2
    exit 1
  fi
  if [ ! -f "$LOCALE" ]; then
    echo "Erreur : DEMO_ARCHIVE : $LOCALE est introuvable" >&2
    exit 1
  fi
  SHA256=$(sha256sum "$LOCALE" | cut -d' ' -f1)
elif [ "$VERSION" = "0.0.0" ]; then
  echo "Erreur : $PIN est provisoire, aucune release ne porte encore l'archive de la carte simulée." >&2
  echo "Pour un essai : DEMO_ARCHIVE=<chemin de steami-demo.zip>, faite dans ${REPO} par « npm run archive:demo -w apps/editor »." >&2
  exit 1
fi

mkdir -p .external

# Verrou : une seule exécution à la fois installe les deux dossiers.
if command -v flock >/dev/null 2>&1; then
  exec 9>"$LOCK"
  if ! flock -w 600 9; then
    echo "Erreur : le verrou $LOCK est toujours pris après 600 s, abandon" >&2
    exit 1
  fi
else
  echo "Attention : flock introuvable, exécution sans verrou" >&2
fi

if [ "${FORCER_DEMO:-0}" != "1" ] \
  && [ -f "$OUTILS/.sha256" ] && [ "$(cat "$OUTILS/.sha256")" = "$SHA256" ] \
  && [ -f "$OUTILS/outils/lecture.mjs" ] && [ -f "$DOSSIER/index.html" ]; then
  echo "Carte simulée ${VERSION} déjà présente dans $SERVIS (FORCER_DEMO=1 pour la reprendre)"
  exit 0
fi

TMP=$(mktemp -d .external/.fetch-XXXXXX)
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/out" "$TMP/servis" "$TMP/outils"

if [ -n "$LOCALE" ]; then
  echo "Carte simulée prise dans DEMO_ARCHIVE ($LOCALE), pas dans une release"
  cp "$LOCALE" "$TMP/demo.zip"
else
  URL="https://github.com/${REPO}/releases/download/editor-v${VERSION}/steami-demo-${VERSION}.zip"
  echo "Téléchargement de la carte simulée ${VERSION}..."
  if ! curl -fL --retry 3 --retry-all-errors --silent --show-error -o "$TMP/demo.zip" "$URL"; then
    echo "Erreur : archive introuvable (${URL})" >&2
    exit 1
  fi
fi
if ! echo "${SHA256}  $TMP/demo.zip" | sha256sum -c --status -; then
  echo "Erreur : sha256 de l'archive de la carte simulée différent de celui épinglé dans ${PIN}" >&2
  exit 1
fi

LISTE=$(unzip -Z1 "$TMP/demo.zip")
if grep -qE '(^/|(^|/)\.\.(/|$))' <<<"$LISTE"; then
  echo "Erreur : l'archive contient des chemins hors du dossier d'extraction" >&2
  exit 1
fi
unzip -q "$TMP/demo.zip" -d "$TMP/out"
if [ -n "$(find "$TMP/out" -type l)" ]; then
  echo "Erreur : l'archive contient des liens symboliques" >&2
  exit 1
fi
for fichier in SHA256SUMS LICENSE licences demo/index.html demo/simulateur/micropython.wasm outils/lecture.mjs; do
  if [ ! -e "$TMP/out/$fichier" ]; then
    echo "Erreur : $fichier absent de l'archive de la carte simulée" >&2
    exit 1
  fi
done
if ! (cd "$TMP/out" && sha256sum -c --quiet SHA256SUMS >/dev/null 2>&1); then
  echo "Erreur : SHA256SUMS ne correspond pas au contenu de l'archive" >&2
  exit 1
fi

mv "$TMP/out/LICENSE" "$TMP/out/licences" "$TMP/out/demo/"
mv "$TMP/out/demo" "$TMP/servis/$(basename "$DOSSIER")"
mv "$TMP/out/outils" "$TMP/out/SHA256SUMS" "$TMP/outils/"
# L'archive date tout de 1980 : à taille égale, Docusaurus garderait la page de la précédente.
find "$TMP/servis" -type f -exec touch {} +
printf '%s\n' "$SHA256" > "$TMP/outils/.sha256"

if [ -e "$OUTILS" ]; then mv "$OUTILS" "$TMP/anciens-outils"; fi
if [ -e "$SERVIS" ]; then mv "$SERVIS" "$TMP/ancien-servis"; fi
mv "$TMP/servis" "$SERVIS"
mv "$TMP/outils" "$OUTILS"
echo "Carte simulée ${VERSION} prête dans $DOSSIER"
