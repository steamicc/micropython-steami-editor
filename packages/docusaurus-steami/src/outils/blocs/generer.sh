#!/bin/bash
# Régénère les blocs des samples de micropython-steami-sample cités par les
# pages Blocs (<Blocs sample="<page>/<exemple>" alt="…" />) :
# static/blocs/<page>__<exemple>.py (code régénéré par Vittascience),
# static/blocs/<page>__<exemple>.svg (image des blocs) et le manifeste
# static/blocs/blocs.json. Rend aussi les blocs isolés cités dans docs/
# (<Bloc type="…" />) : static/blocs/bloc__<type>.svg et le manifeste
# static/blocs/blocs-isoles.json.
#
# Usage : bash node_modules/@steamicc/docusaurus-steami/src/outils/blocs/generer.sh <dossier-interfaces>
#   <dossier-interfaces> : checkout de steamicc/interfaces au commit que le
#   sample épingle dans son interfaces.json (racine de l'archive) ; un autre
#   commit est refusé. Ce commit est noté dans le manifeste.
#
# Étapes : extraction des programmes (extraire.mjs), mise à
# l'écart des programmes inchangés (même empreinte, même commit d'interfaces,
# fichiers présents : ni conversion ni rendu, fichiers gardés tels quels),
# conversion des autres en projets Vittascience (py2vitta.py --strict
# --require-equivalent), rendu SVG (render-blocks.mjs, navigateur lancé par
# with-steami-browser.sh), puis mise à jour de static/blocs/ et du manifeste
# (manifeste.mjs). Les blocs isolés suivent le même chemin :
# mise à l'écart des blocs inchangés (même commit d'interfaces, image
# présente), rendu des autres par rendre-blocs.mjs dans le même
# navigateur, puis mise à jour par manifeste.mjs.
#
# Un programme qui échoue (conversion, blocs génériques, code régénéré
# différent, rendu) garde ses anciens fichiers et son ancienne entrée ; il est
# listé dans blocs-echecs.md (corps de la PR du workflow blocs.yml), comme un
# bloc isolé dont le rendu échoue (type inconnu de l'éditeur…), qui garde son
# ancienne image. Le code de sortie reste 0 dans ce cas. Il vaut 1 si
# l'outillage est en panne, et aussi quand tous les programmes et blocs isolés
# cités (au moins un) sont en échec : c'est le signe d'une panne (navigateur,
# py2vitta…), pas d'un programme fautif.
#
# Les programmes viennent de l'archive épinglée du sample : lancer
# scripts/fetch-micropython-sample.sh du site avant. Ports du navigateur de rendu :
# STEAMI_HTTP_PORT et STEAMI_DEBUG_PORT (8000 et 9222 par défaut).

set -euo pipefail

if [ "$#" -ne 1 ]; then
  echo "Usage : bash node_modules/@steamicc/docusaurus-steami/src/outils/blocs/generer.sh <dossier-interfaces>" >&2
  exit 2
fi
interfaces=$(cd "$1" && pwd)
scripts_interfaces="$interfaces/.github/scripts"
for f in py2vitta.py render-blocks.mjs with-steami-browser.sh; do
  if [ ! -f "$scripts_interfaces/$f" ]; then
    echo "Erreur : $scripts_interfaces/$f introuvable (checkout de steamicc/interfaces ?)" >&2
    exit 1
  fi
done
commit=$(git -C "$interfaces" rev-parse HEAD)

# À lancer à la racine du site ; les outils sont à côté de ce script.
outils=$(cd "$(dirname "$0")" && pwd)

# Une seule version de l'éditeur : celle que le sample épingle.
epingle=$(node "$outils"/extraire.mjs --commit-interfaces)
if [ "$commit" != "$epingle" ]; then
  echo "Erreur : $interfaces est au commit $commit, le sample épingle $epingle (interfaces.json de l'archive)" >&2
  exit 1
fi

travail=$(mktemp -d)
trap 'rm -rf "$travail"' EXIT
mkdir -p "$travail/programmes" "$travail/vitta" "$travail/svg"

node "$outils"/extraire.mjs "$travail/programmes"
node "$outils"/manifeste.mjs trier "$travail" "$commit"
programmes=("$travail"/programmes/*.py)
if [ ! -e "${programmes[0]}" ]; then
  echo "Aucun programme à convertir."
else
  echo "Conversion de ${#programmes[@]} programme(s) en blocs (interfaces $commit)..."
  # Code de sortie non nul dès qu'un programme échoue : le rapport dit lequel.
  if ! python3 "$scripts_interfaces/py2vitta.py" "${programmes[@]}" \
    --out-dir "$travail/vitta" --strict --require-equivalent --report "$travail/rapport.json"; then
    echo "py2vitta.py signale au moins un échec (détail dans le rapport)."
  fi
  if [ ! -f "$travail/rapport.json" ]; then
    echo "Erreur : py2vitta.py n'a pas écrit son rapport" >&2
    exit 1
  fi
  projets=("$travail"/vitta/*_vitta.py)
  if [ -e "${projets[0]}" ]; then
    echo "Rendu SVG de ${#projets[@]} projet(s)..."
    # Rendu manquant = échec du programme, constaté par manifeste.mjs.
    if ! bash "$scripts_interfaces/with-steami-browser.sh" "$interfaces" \
      node "$scripts_interfaces/render-blocks.mjs" --out-dir "$travail/svg" "${projets[@]}"; then
      echo "render-blocks.mjs signale au moins un échec."
    fi
  fi
fi

mapfile -t blocs_isoles <"$travail/blocs-isoles.txt"
if [ "${#blocs_isoles[@]}" -eq 0 ]; then
  echo "Aucun bloc isolé à rendre."
else
  echo "Rendu SVG de ${#blocs_isoles[@]} bloc(s) isolé(s)..."
  # Rendu manquant = échec du bloc, constaté par manifeste.mjs.
  if ! bash "$scripts_interfaces/with-steami-browser.sh" "$interfaces" \
    node "$outils"/rendre-blocs.mjs --out-dir "$travail/svg" "${blocs_isoles[@]}"; then
    echo "rendre-blocs.mjs signale au moins un échec."
  fi
fi

node "$outils"/manifeste.mjs maj "$travail" "$commit"
