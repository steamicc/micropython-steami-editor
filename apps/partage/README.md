# Sharing service (`partage.steami.cc`)

A small HTTP service that keeps **encrypted copies** of the programs that students share by short
link from the editor. The editor encrypts the project in the browser with a key derived from the
link; the service stores the result in an S3 bucket and hands it back to whoever knows the link.

## What it sees, what it cannot see

- It sees: the size of a copy, its dates, the hash of its deletion token, and, while a request
  lasts, the IP address of the client (used for the limits below, never written to the logs).
- It cannot see: the program, the project name, the link or its key. The key comes from the slug of
  the link, which the editor keeps in the part of the URL after `#`: it is never sent. The copy
  is stored under a number derived from the slug, which is not the slug.
- No cookie, no audience measurement. The logs hold the start and stop of the service and, for a
  store failure, the operation and the status (no copy number, no address).

This is not anonymity: whoever has the link can read the copy, and an operator who captures the
traffic can see the addresses that connect.

## Routes

| Route                    | Effect                                                                                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `PUT /v1/copies/<id>`    | Stores a copy (never overwrites). Header `X-Empreinte-Jeton`: SHA-256 (hex) of the deletion token. 201 created, 200 same copy again, 409 number taken, 410 deleted |
| `GET /v1/copies/<id>`    | Returns the copy and renews its lease. 404 absent or expired, 410 deleted                                                                                          |
| `DELETE /v1/copies/<id>` | Deletes the copy. Header `Authorization: Bearer <token>` (32 hex characters). 204, 403 wrong token                                                                 |
| `GET /sante`             | `{"pret": true}` once the service has counted the store (creations answer 503 before)                                                                              |

`<id>` is 32 lowercase hex characters. Answers carry `Cache-Control: no-store` and `X-Partage: 1`
(the editor uses it to tell the service from a captive portal). CORS is limited to the origins of
`ORIGINES`. Other statuses: 400 invalid, 413 too big (1 MiB at most), 429 too many requests, 503
unavailable, 507 full.

## Format of a copy

`0x01 | nonce (12 bytes) | AES-256-GCM(deflate-raw(JSON v1))`, authenticated with `0x01 | id`.
Keys and number are derived from the slug with HKDF-SHA-256: see
[`apps/editor/src/partage/chiffrement.mjs`](../editor/src/partage/chiffrement.mjs), the only
definition. The service only checks the size (29 bytes at least, 1 MiB at most).

## Lease

A copy is kept at least one year after its last opening. On a read, an object older than 30 days is
rewritten as is (conditional write, so that a copy deleted meanwhile does not come back). A lifecycle
rule of the bucket erases objects older than 395 days, and the service refuses them too. A deleted
copy is replaced by an empty mark under the same number (also erased after 395 days): nobody can
put another content at that address.

## Configuration (environment)

| Variable                                                      | Default                    | Role                                                                                                               |
| ------------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `S3_ADRESSE`, `S3_REGION`, `S3_SEAU`, `S3_ACCES`, `S3_SECRET` | none, all required         | Bucket (endpoint, region, name, access key, secret key)                                                            |
| `STOCKAGE`                                                    | `s3`                       | `memoire`: in-memory store for development, everything is lost at stop                                             |
| `PORT`                                                        | `8080`                     | Listening port                                                                                                     |
| `ORIGINES`                                                    | `https://python.steami.cc` | Allowed CORS origins, comma separated, no final `/`                                                                |
| `ENTETE_IP`                                                   | `x-real-ip`                | Header that carries the client address (set by the gateway). Never `X-Forwarded-For`, which the client can provide |

An error names the variable, never its value.

## Run locally

```bash
STOCKAGE=memoire node apps/partage/src/principal.mjs
curl -s localhost:8080/sante
```

Tests: `npm test` at the root. Image and store contract, with Docker, curl and node (builds the
image, starts a test S3 store and the service, tries both, removes everything):

```bash
npm ci
apps/partage/scripts/essai-image.sh
```

The CI runs the same script. The image is built from the root of the repository
(`docker build -f apps/partage/Dockerfile .`): Node 26.13.1 on Alpine pinned by digest, no root user,
`aws4fetch` at the version and integrity of `package-lock.json` as only dependency.

## Limits

Thresholds are in `src/limites.mjs` and `src/places.mjs`.

- 1 MiB per copy; per address, 60 creations and 300 reads per minute and 50 MiB created per day; for the
  whole service, 200 MiB created per day and 10 GiB in all.
- At most 50 requests in progress at once (30 per address): they bound the memory of the instance
  (measured under 256 MB with stalled uploads and slow reads).
- An IPv6 address counts through its `/64` prefix: a whole prefix shares its quotas, and so does a
  school behind one address.
- The counters per address are in memory: they are lost when the instance sleeps or restarts. The
  totals of the service are recounted at start by listing the bucket. A script can therefore fill the
  quota of the day: creations stop, reads continue.
- One instance at most. A billing alert warns, it does not stop spending: the single instance and
  the 10 GiB ceiling are what bound the cost.

## Removing a reported copy

With the link that was reported, from a clone of the repository, with the `S3_*` variables of the
service:

```bash
node apps/partage/scripts/supprimer.mjs '<link>'
```

The script derives the number, asks for confirmation, deletes the content and leaves the empty mark.
Without the link nothing can be read or found.

## Opening the service

Nothing below is done yet: each step needs an explicit agreement (account, spending, DNS). What is
not verified yet is marked **to verify**. In this order:

1. **Account and project** at Scaleway, in the region **Paris (`fr-par`)**. Create a dedicated
   project.
2. **Billing alert** on that project. It warns, it does not stop spending.
3. **Bucket**: Object Storage, `fr-par`, **private**, **without versioning**.
4. **Lifecycle rule**: prefix `copies/`, expiration after **395 days**.
5. **API key** limited to that bucket (a dedicated IAM application and policy), nothing else.
6. **Trial of the real bucket**: with the `S3_*` variables of the service,
   `node apps/partage/scripts/essai-stockage.mjs` must print `conforme`. Otherwise, do not go on.
7. **Publish the image**: run the workflow `image-partage` from `main` (Actions tab). It tries the
   image and pushes `ghcr.io/steamicc/steami-partage:AAAA.MM.N`. Make the package public and link it
   to the repository if needed. **To verify**: that the container platform can pull it.
8. **Container** (serverless containers): the image of step 7, **0.14 vCPU, 256 MB**, minimum
   **0**, maximum **1** instance, concurrency **50** (the number of places of the service), the `S3_*`
   variables (secret key as a secret), `ORIGINES` left to its default.
9. **Logs** kept **1 day**. **To verify**: what the platform writes in them on its own (requests,
   addresses, paths): the service itself writes no address and no copy number. If the platform
   does, find out how to turn it off, or say so in the privacy text.
10. **Client address**: **to verify** that the gateway sets `X-Real-IP` itself and replaces what the
    client sends (send a request with a forged `X-Real-IP` and check the address the service sees,
    for instance through the limits). Otherwise change `ENTETE_IP` or stop here.
11. **DNS**: name `partage.steami.cc` towards the container, with its certificate. Check
    `GET https://partage.steami.cc/sante`.
12. **Opinion of the DPO** on the processing (hosting in France, no account, no cookie, addresses
    seen during a request) and on the privacy text of the editor.
13. **Pin the service in the editor**: fill `apps/editor/epinglage/partage.json` (it comes with a
    later pull request). Until then the feature stays off.
14. **Trial**: create a link in the editor, open it in a private window, delete it with its token,
    report-and-delete another with `supprimer.mjs`. Check the bucket and the logs.
15. **Going back**: empty `apps/editor/epinglage/partage.json` (the editor offers the long link
    again, nothing else changes), then scale the container to 0. Copies stay in the bucket until
    they expire or are deleted; delete the bucket to erase them all.
