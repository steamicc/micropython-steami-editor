#!/usr/bin/env bash
# Tries the image of the service against a real S3 store (versitygw, posix backend,
# pinned by digest), in CI and locally. From the root of the repository, after npm ci:
#   apps/partage/scripts/essai-image.sh [image]
# Without argument the image is built as steami-partage:essai. Starts two containers
# and a network, and removes them whatever happens (the images stay). Needs docker,
# curl, node.
set -euo pipefail

STORE_IMAGE='versity/versitygw@sha256:6c597c8e9f7aa4ea25ebc1c414349949d1b385a08eac84705e1ec2a876bb8158'
IMAGE="${1:-}"
# Temporary files; its random name also makes the names below unique.
TRAVAIL="$(mktemp -d)"
SUFFIX="${TRAVAIL##*.}"
RESEAU="partage-essai-$SUFFIX"
STOCKAGE="partage-essai-stockage-$SUFFIX"
SERVICE="partage-essai-service-$SUFFIX"
ACCES='essai-acces'
SECRET='essai-secret-0123456789'
SEAU='essai'

cd "$(git rev-parse --show-toplevel)"

nettoyer() {
  docker rm -fv "$SERVICE" "$STOCKAGE" >/dev/null 2>&1 || true
  docker network rm "$RESEAU" >/dev/null 2>&1 || true
  rm -rf "${TRAVAIL:?}"
}
trap nettoyer EXIT

echec() {
  echo "ÉCHEC : $*" >&2
  docker logs "$SERVICE" 2>&1 | tail -n 20 >&2 || true
  exit 1
}

# Waits until the command succeeds (30 s at most), no fixed pause.
attendre() {
  local nom="$1"
  shift
  for _ in $(seq 1 150); do
    if "$@" >/dev/null 2>&1; then return 0; fi
    sleep 0.2
  done
  echec "$nom ne répond pas"
}

# Address on the host of the port 8080 / 7070 of a container.
port_de() { docker port "$1" "$2/tcp" | head -n 1 | sed 's/.*://'; }

if [ -z "$IMAGE" ]; then
  # Used by its identifier: another run may move the tag meanwhile.
  docker build -f apps/partage/Dockerfile --iidfile "$TRAVAIL/image" -t steami-partage:essai .
  IMAGE="$(cat "$TRAVAIL/image")"
fi

echo "== contenu de l'image"
UTILISATEUR="$(docker run --rm --entrypoint id "$IMAGE" -u)"
[ "$UTILISATEUR" != 0 ] || echec "l'image tourne en root"
FICHIERS="$(docker run --rm --entrypoint find "$IMAGE" /app)"
# The list is the right one: the checks below could not fail on an empty list.
grep -qx '/app/src/principal.mjs' <<<"$FICHIERS" || echec 'le service est absent'
if grep -E '\.test\.|/@steamicc(/|$)' <<<"$FICHIERS"; then
  echec "l'image contient un test ou un paquet @steamicc"
fi
echo "utilisateur $UTILISATEUR, ni test ni paquet @steamicc"

# Docker Hub sometimes answers 502 for a moment.
docker image inspect "$STORE_IMAGE" >/dev/null 2>&1 ||
  for pause in 5 20 0; do
    if docker pull -q "$STORE_IMAGE"; then break; fi
    [ "$pause" != 0 ] || echec "l'image du stockage n'a pas pu être téléchargée"
    sleep "$pause"
  done

docker network create "$RESEAU" >/dev/null
docker run -d --name "$STOCKAGE" --network "$RESEAU" -v /data -p 127.0.0.1::7070 \
  -e ROOT_ACCESS_KEY="$ACCES" -e ROOT_SECRET_KEY="$SECRET" \
  "$STORE_IMAGE" posix /data >/dev/null
PORT_STOCKAGE="$(port_de "$STOCKAGE" 7070)"
# Any answer of the store, even a refusal, means that it is up.
attendre 'le stockage' curl -s -o /dev/null "http://127.0.0.1:$PORT_STOCKAGE/"

# versitygw answers for its default region only (the real bucket is in fr-par).
export S3_ADRESSE="http://127.0.0.1:$PORT_STOCKAGE" S3_REGION=us-east-1 S3_SEAU="$SEAU" \
  S3_ACCES="$ACCES" S3_SECRET="$SECRET"

# The bucket has to exist first: a signed PUT /<bucket>.
node --input-type=module -e "
import { AwsV4Signer } from 'aws4fetch';
const { url, ...requete } = await new AwsV4Signer({
  method: 'PUT', url: process.env.S3_ADRESSE + '/' + process.env.S3_SEAU,
  accessKeyId: process.env.S3_ACCES, secretAccessKey: process.env.S3_SECRET,
  region: process.env.S3_REGION, service: 's3',
}).sign();
const reponse = await fetch(url, requete);
if (!reponse.ok) throw new Error('seau : ' + reponse.status);
" || echec 'création du seau'

echo '== essai-stockage.mjs'
RESULTAT="$(node apps/partage/scripts/essai-stockage.mjs)" || { echo "$RESULTAT"; echec 'stockage non conforme'; }
echo "$RESULTAT"
[ "$RESULTAT" = 'conforme' ] || echec 'stockage non conforme'

# The service, as the platform runs it: 256 MB, no swap, store reached by its name.
docker run -d --name "$SERVICE" --network "$RESEAU" -p 127.0.0.1::8080 \
  --memory 256m --memory-swap 256m \
  -e S3_ADRESSE="http://$STOCKAGE:7070" -e S3_REGION=us-east-1 -e S3_SEAU="$SEAU" \
  -e S3_ACCES="$ACCES" -e S3_SECRET="$SECRET" \
  "$IMAGE" >/dev/null
BASE="http://127.0.0.1:$(port_de "$SERVICE" 8080)"
# Ready: the count of the store is over (creations are open).
attendre 'le service' bash -c "curl -fs '$BASE/sante' | grep -q '\"pret\":true'"

echo '== PUT, GET, DELETE, GET'
ID="$(node -e "console.log(require('node:crypto').randomBytes(16).toString('hex'))")"
JETON="$(node -e "console.log(require('node:crypto').randomBytes(16).toString('hex'))")"
EMPREINTE="$(printf '%s' "$JETON" | sha256sum | cut -d' ' -f1)"
ADRESSE_CLIENT='203.0.113.77'
CORPS="$TRAVAIL/corps"
RELU="$TRAVAIL/relu"
head -c 4096 /dev/urandom >"$CORPS"
code() { curl -s -o "${2:-/dev/null}" -w '%{http_code}' -H "X-Real-IP: $ADRESSE_CLIENT" "${@:3}" "$BASE/v1/copies/$ID" -X "$1"; }

[ "$(code PUT '' -H "X-Empreinte-Jeton: $EMPREINTE" --data-binary "@$CORPS" -H 'Content-Type: application/octet-stream')" = 201 ] || echec 'PUT : 201 attendu'
[ "$(code GET "$RELU")" = 200 ] || echec 'GET : 200 attendu'
cmp -s "$CORPS" "$RELU" || echec 'GET : contenu différent'
[ "$(code DELETE '' -H "Authorization: Bearer $JETON")" = 204 ] || echec 'DELETE : 204 attendu'
[ "$(code GET)" = 410 ] || echec 'GET après DELETE : 410 attendu'
echo 'PUT 201, GET 200 (contenu identique), DELETE 204, GET 410'

echo '== journaux'
JOURNAL="$(docker logs "$SERVICE" 2>&1)"
echo "$JOURNAL"
case "$JOURNAL" in *"$ID"*) echec 'le numéro de copie est dans les journaux' ;; esac
case "$JOURNAL" in *"$JETON"* | *"$EMPREINTE"*) echec 'le jeton est dans les journaux' ;; esac
if grep -Eq '[0-9]{1,3}(\.[0-9]{1,3}){3}|[0-9a-fA-F]{0,4}(:[0-9a-fA-F]{0,4}){3,}' <<<"$JOURNAL"; then
  echec 'une adresse est dans les journaux'
fi

echo '== arrêt'
DEBUT="$(date +%s%N)"
docker stop -t 10 "$SERVICE" >/dev/null
DUREE_MS=$((($(date +%s%N) - DEBUT) / 1000000))
SORTIE="$(docker inspect -f '{{.State.ExitCode}}' "$SERVICE")"
echo "code de sortie $SORTIE en $DUREE_MS ms"
[ "$SORTIE" = 0 ] || echec "arrêt : code de sortie $SORTIE au lieu de 0"
[ "$DUREE_MS" -lt 10000 ] || echec "arrêt : $DUREE_MS ms, 10 s ou plus"
[ "$(docker logs "$SERVICE" 2>&1 | tail -n 1)" = 'service arrêté' ] || echec 'arrêt : « service arrêté » absent'
echo 'image conforme'
