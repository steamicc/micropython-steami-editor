#!/bin/bash
# Récupère les firmwares et la pile radio épinglés servis par le wiki :
#   - MicroPython (release micropython-steami-lib, micropython.json)
#     -> static/micropython/{firmware.bin,index.json}
#   - bibliothèques absentes du firmware (même release, greffon/bibliotheques du paquet @steamicc/docusaurus-steami)
#     -> static/micropython/lib/{index.json,<bibliothèque>/*.mpy}
#   - DAPLink (release steamicc/DAPLink, daplink.json)
#     -> static/daplink/{firmware.bin,firmware.json} (format du Codespace)
#   - pile radio BLE (release steamicc/DapLink-EasyFlash, pile-radio.json)
#     -> static/pile-radio/{operateur.hex,installation.hex,index.json}
#     (index.json porte le sha256 de installation.hex : sha256Installation)
# Les fichiers téléchargés sont traités comme non fiables : téléchargement et
# sha256 se font dans un dossier de préparation de .external/ (même système de
# fichiers que les cibles, ignoré par git et par Docusaurus), puis la cible est
# échangée par renommage. Une erreur ne remplace donc jamais l'existant.
#
# Rien n'est téléchargé quand le firmware est déjà là pour la version épinglée
# (sha256 du .bin égal à celui épinglé ; pour les bibliothèques, sha256 de
# chaque fichier égal à celui de leur index). FORCER_FIRMWARES=1 force le
# téléchargement.
#
# Les package.json des bibliothèques et les fichiers de la pile radio, versionnés
# dans leur dépôt, sont lus dans un clone git léger au tag épinglé, un par dépôt :
# raw.githubusercontent.com, demandé fichier par fichier, répond souvent 503.
#
# Pour les tests : FIRMWARES_URL_BASE (défaut https://github.com) remplace l'hôte
# des releases, DEPOTS_GIT_BASE (même défaut) celui des dépôts git,
# PILE_RADIO_URL_BASE et BIBLIOTHEQUES_URL_BASE remplacent les clones par des
# fichiers rangés en <base>/<owner>/<dépôt>/<tag>/, REPRISES et ATTENTE_REPRISE
# règlent les nouveaux essais (nombre, et secondes avant le premier).

set -euo pipefail

BASE="${FIRMWARES_URL_BASE:-https://github.com}"
GIT_BASE="${DEPOTS_GIT_BASE:-https://github.com}"
PILE_BASE="${PILE_RADIO_URL_BASE:-}"
BIB_BASE="${BIBLIOTHEQUES_URL_BASE:-}"
FORCE="${FORCER_FIRMWARES:-0}"
REPRISES="${REPRISES:-4}"
ATTENTE_REPRISE="${ATTENTE_REPRISE:-3}"

mkdir -p .external static
TMP=$(mktemp -d .external/.fetch-XXXXXX)
trap 'rm -rf "$TMP"' EXIT

# cloner DEPOT TAG CHEMIN : range CHEMIN de steamicc/DEPOT au TAG dans
# $TMP/git/steamicc/DEPOT/TAG, avec de nouveaux essais de plus en plus espacés.
cloner() {
  local depot="$1" tag="$2" chemin="$3" essai=0 attente="$ATTENTE_REPRISE"
  local dest="$TMP/git/steamicc/$depot/$tag"
  mkdir -p "$(dirname "$dest")"
  until git -c advice.detachedHead=false clone --quiet --depth 1 --filter=blob:none --sparse \
      --branch "$tag" "$GIT_BASE/steamicc/$depot.git" "$dest" \
    && git -C "$dest" sparse-checkout set "$chemin"; do
    rm -rf "$dest"
    essai=$((essai + 1))
    if [ "$essai" -gt "$REPRISES" ]; then
      echo "Erreur : dépôt steamicc/${depot} introuvable au tag ${tag} (${GIT_BASE}). Vérifier le réseau et la version épinglée" >&2
      exit 1
    fi
    echo "Clone de steamicc/${depot} en échec, nouvel essai ${essai}/${REPRISES} dans ${attente} s" >&2
    sleep "$attente"
    attente=$((attente * 2))
  done
}

# firmware_a_jour DEST SHA256 : le .bin présent a le sha256 épinglé et l'index existe.
firmware_a_jour() {
  local dest="$1" sha="$2" json="$3"
  [ "$FORCE" != "1" ] && [ -f "$dest/firmware.bin" ] && [ -f "$dest/$json" ] \
    && [ "$(sha256sum "$dest/firmware.bin" | cut -d' ' -f1)" = "$sha" ] \
    && [ "$(node -p "require('./$dest/$json').sha256" 2>/dev/null)" = "$sha" ]
}

# telecharger NOM URL SHA256 PIN SORTIE
telecharger() {
  local nom="$1" url="$2" sha="$3" pin="$4" out="$5"
  echo "Téléchargement du firmware ${nom}..."
  if ! curl -fL --retry "$REPRISES" --retry-all-errors --silent --show-error -o "$out" "$url"; then
    echo "Erreur : firmware ${nom} introuvable (${url}). Vérifier le réseau (github.com) et la version épinglée dans ${pin}" >&2
    exit 1
  fi
  if ! echo "${sha}  ${out}" | sha256sum -c --status -; then
    echo "Erreur : sha256 du firmware ${nom} différent de celui épinglé dans ${pin}" >&2
    exit 1
  fi
}

# installer DEST STAGE : échange par renommage.
installer() {
  local dest="$1" stage="$2"
  mkdir -p "$(dirname "$dest")"
  if [ -e "$dest" ]; then mv "$dest" "$stage.old"; fi
  mv "$stage" "$dest"
}

# --- MicroPython ---
# Le firmware et les bibliothèques sont compilés ensemble (même release) et le
# dossier est échangé d'un bloc : jamais les bibliothèques d'un autre firmware.
MPY_VERSION=$(node -p "require('./micropython.json').version")
MPY_SHA=$(node -p "require('./micropython.json').sha256")
MPY_DEST="static/micropython"
MPY_RELEASE="${BASE}/steamicc/micropython-steami-lib/releases/download/${MPY_VERSION}"
# L'outil est à côté de ce script, dans le paquet.
BIB_OUTIL="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/bibliotheques-micropython.mjs"

bibliotheques_a_jour() {
  [ "$FORCE" != "1" ] && node "$BIB_OUTIL" a-jour "$MPY_DEST/lib" "$MPY_VERSION"
}

# recuperer QUOI URL SORTIE : téléchargement sans empreinte épinglée ; le
# contenu est contrôlé par $BIB_OUTIL.
recuperer() {
  if ! curl -fL --retry "$REPRISES" --retry-all-errors --silent --show-error -o "$3" "$2"; then
    echo "Erreur : $1 introuvable ($2)" >&2
    exit 1
  fi
}

# hors_du_firmware DOSSIER : sortie 0 si lib/DOSSIER/.not-frozen existe au tag
# épinglé (le pilote n'est plus gelé), 1 s'il n'existe pas (HTTP 404, ou fichier
# absent pour une adresse file://). Toute autre réponse arrête le script : un doute
# ne doit pas retirer un pilote.
hors_du_firmware() {
  local url="${BIB_BASE}/steamicc/micropython-steami-lib/${MPY_VERSION}/lib/$1/.not-frozen"
  local code statut=0
  code=$(curl -fsL --retry "$REPRISES" -o /dev/null -w '%{http_code}' "$url") || statut=$?
  if [ "$statut" = 0 ]; then return 0; fi
  if { [ "$statut" = 22 ] && [ "$code" = 404 ]; } || [ "$statut" = 37 ]; then return 1; fi
  echo "Erreur : réponse inattendue pour ${url} (curl ${statut}, HTTP ${code})" >&2
  exit 1
}

# preparer_bibliotheques STAGE : noms des fichiers lus dans le package.json de
# chaque bibliothèque au tag épinglé, empreintes dans le SHA256SUMS de la
# release, accepté seulement s'il porte le sha256 épinglé du firmware. Un pilote
# V1a/V1b n'est servi que hors du firmware ; ses fichiers, joints à plat à la
# release (wsen_pads.device.mpy), sont rangés dans leur dossier.
preparer_bibliotheques() {
  local stage="$1" dl="$TMP/bib" source nom condition sha fichier
  mkdir -p "$dl" "$stage"
  echo "Téléchargement des bibliothèques MicroPython ${MPY_VERSION}..."
  if [ -z "$BIB_BASE" ]; then
    cloner micropython-steami-lib "$MPY_VERSION" lib
    BIB_BASE="file://$PWD/$TMP/git"
  fi
  recuperer "SHA256SUMS de MicroPython ${MPY_VERSION}" "$MPY_RELEASE/SHA256SUMS" "$dl/SHA256SUMS"
  node "$BIB_OUTIL" noms > "$dl/noms"
  while read -r source nom condition; do
    if [ "$condition" = v1ab ] && ! hors_du_firmware "$source"; then continue; fi
    recuperer "package.json de la bibliothèque ${nom}" \
      "${BIB_BASE}/steamicc/micropython-steami-lib/${MPY_VERSION}/lib/${source}/package.json" \
      "$dl/package.json"
    node "$BIB_OUTIL" liste "$dl/package.json" "$dl/SHA256SUMS" "$MPY_VERSION" "$MPY_SHA" > "$dl/liste"
    mkdir "$stage/$nom"
    while read -r sha fichier; do
      mkdir -p "$(dirname "$stage/$nom/$fichier")"
      recuperer "fichier ${fichier} de la bibliothèque ${nom}" "$MPY_RELEASE/${fichier//\//.}" "$stage/$nom/$fichier"
      if ! echo "${sha}  ${stage}/${nom}/${fichier}" | sha256sum -c --status -; then
        echo "Erreur : sha256 de ${fichier} (bibliothèque ${nom}) différent de celui de SHA256SUMS" >&2
        exit 1
      fi
    done < "$dl/liste"
  done < "$dl/noms"
  node "$BIB_OUTIL" index "$stage" "$MPY_VERSION"
}

if firmware_a_jour "$MPY_DEST" "$MPY_SHA" index.json; then
  MPY_PRESENT=1
  echo "Firmware MicroPython ${MPY_VERSION} déjà présent dans $MPY_DEST (FORCER_FIRMWARES=1 pour le retélécharger)"
else
  MPY_PRESENT=0
fi
if [ "$MPY_PRESENT" = 1 ] && bibliotheques_a_jour; then
  echo "Bibliothèques MicroPython ${MPY_VERSION} déjà présentes dans $MPY_DEST/lib (FORCER_FIRMWARES=1 pour les retélécharger)"
else
  mkdir -p "$TMP/mpy"
  if [ "$MPY_PRESENT" = 1 ]; then
    cp "$MPY_DEST/firmware.bin" "$MPY_DEST/index.json" "$TMP/mpy/"
  else
    telecharger "MicroPython ${MPY_VERSION}" \
      "$MPY_RELEASE/steami-micropython-firmware-${MPY_VERSION}.bin" \
      "$MPY_SHA" micropython.json "$TMP/mpy/firmware.bin"
    printf '{"version": "%s", "taille": %s, "sha256": "%s"}\n' \
      "$MPY_VERSION" "$(stat -c %s "$TMP/mpy/firmware.bin")" "$MPY_SHA" > "$TMP/mpy/index.json"
  fi
  preparer_bibliotheques "$TMP/mpy/lib"
  installer "$MPY_DEST" "$TMP/mpy"
  echo "Firmware et bibliothèques MicroPython ${MPY_VERSION} prêts dans $MPY_DEST"
fi

# --- DAPLink ---
DAP_RELEASE=$(node -p "require('./daplink.json').release")
DAP_SHA=$(node -p "require('./daplink.json').sha256")
DAP_DEST="static/daplink"

if firmware_a_jour "$DAP_DEST" "$DAP_SHA" firmware.json; then
  echo "Firmware DAPLink ${DAP_RELEASE} déjà présent dans $DAP_DEST (FORCER_FIRMWARES=1 pour le retélécharger)"
else
  mkdir -p "$TMP/dap"
  telecharger "DAPLink ${DAP_RELEASE}" \
    "${BASE}/steamicc/DAPLink/releases/download/${DAP_RELEASE}/stm32f103xb_steami32_if_crc.bin" \
    "$DAP_SHA" daplink.json "$TMP/dap/firmware.bin"
  # Même format que le Dockerfile du Codespace : numero = après le dernier point,
  # date = release sans le numéro, sans tirets, en entier.
  printf '{"release": "%s", "numero": %s, "date": %s, "taille": %s, "sha256": "%s"}\n' \
    "$DAP_RELEASE" "${DAP_RELEASE##*.}" \
    "$(printf '%s' "${DAP_RELEASE%.*}" | tr -d '-')" \
    "$(stat -c %s "$TMP/dap/firmware.bin")" "$DAP_SHA" > "$TMP/dap/firmware.json"
  installer "$DAP_DEST" "$TMP/dap"
  echo "Firmware DAPLink ${DAP_RELEASE} prêt dans $DAP_DEST"
fi

# --- Pile radio ---
PILE_RELEASE=$(node -p "require('./pile-radio.json').release")
PILE_VERSION=$(node -p "require('./pile-radio.json').version")
PILE_SECTEURS=$(node -p "require('./pile-radio.json').secteurs")
PILE_OPERATEUR="wb55_operator.hex"
PILE_OPERATEUR_SANS_FIN="wb55_operator_no_end.hex"
PILE_FICHIER="stm32wb5xxG_BLE_HCILayer_fw.hex"
PILE_DEST="static/pile-radio"

# pile_index SHA256 : index servi au navigateur. sha256Installation est
# l'empreinte de installation.hex, vérifiée par le bouton « Vérifier la pile
# radio » avant DELETE.
pile_index() {
  printf '{"release": "%s", "pile": "BLE HCI Layer", "version": "%s", "secteurs": %s, "sha256Installation": "%s"}' \
    "$PILE_RELEASE" "$PILE_VERSION" "$PILE_SECTEURS" "$1"
}

# pile_a_jour : l'operator présent a le sha256 épinglé, installation.hex existe
# et l'index est celui de la release épinglée, avec l'empreinte de
# installation.hex présent (un index sans empreinte est refait).
pile_a_jour() {
  [ "$FORCE" != "1" ] && [ -f "$PILE_DEST/installation.hex" ] && [ -f "$PILE_DEST/index.json" ] \
    && [ "$(sha256sum "$PILE_DEST/operateur.hex" 2>/dev/null | cut -d' ' -f1)" = \
         "$(node -p "require('./pile-radio.json').fichiers['$PILE_OPERATEUR']")" ] \
    && [ "$(cat "$PILE_DEST/index.json")" = \
         "$(pile_index "$(sha256sum "$PILE_DEST/installation.hex" | cut -d' ' -f1)")" ]
}

if pile_a_jour; then
  echo "Pile radio ${PILE_RELEASE} déjà présente dans $PILE_DEST (FORCER_FIRMWARES=1 pour la retélécharger)"
else
  mkdir -p "$TMP/pile"
  if [ -z "$PILE_BASE" ]; then
    cloner DapLink-EasyFlash "$PILE_RELEASE" wireless_stack
    PILE_BASE="file://$PWD/$TMP/git"
  fi
  for nom in "$PILE_OPERATEUR" "$PILE_OPERATEUR_SANS_FIN" "$PILE_FICHIER"; do
    telecharger "de la pile radio ${nom}" \
      "${PILE_BASE}/steamicc/DapLink-EasyFlash/${PILE_RELEASE}/wireless_stack/${nom}" \
      "$(node -p "require('./pile-radio.json').fichiers['$nom']")" pile-radio.json "$TMP/pile/$nom"
  done
  mkdir -p "$TMP/pile-radio"
  cp "$TMP/pile/$PILE_OPERATEUR" "$TMP/pile-radio/operateur.hex"
  cat "$TMP/pile/$PILE_OPERATEUR_SANS_FIN" "$TMP/pile/$PILE_FICHIER" > "$TMP/pile-radio/installation.hex"
  pile_index "$(sha256sum "$TMP/pile-radio/installation.hex" | cut -d' ' -f1)" \
    > "$TMP/pile-radio/index.json"
  installer "$PILE_DEST" "$TMP/pile-radio"
  echo "Pile radio ${PILE_RELEASE} prête dans $PILE_DEST"
fi
