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
- No cookie, no audience measurement. The logs never hold a copy number, a token or an address (see
  [Logs](#logs)).

This has limits: whoever has the link can read the copy, and an operator who captures the traffic can
see the addresses that connect.

## Routes

| Route                    | Effect                                                                                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `PUT /v1/copies/<id>`    | Stores a copy (never overwrites). Header `X-Empreinte-Jeton`: SHA-256 (hex) of the deletion token. 201 created, 200 same copy again, 409 number taken, 410 deleted |
| `GET /v1/copies/<id>`    | Returns the copy and renews its lease. 404 absent or expired, 410 deleted                                                                                          |
| `DELETE /v1/copies/<id>` | Deletes the copy. Header `Authorization: Bearer <token>` (32 hex characters). 204 deleted, 403 wrong token, 404 absent or expired, 410 already deleted             |
| `GET /sante`             | `{"pret": true}` once the service has counted the store (creations wait for it, see below)                                                                         |

`<id>` is 32 lowercase hex characters. Answers carry `Cache-Control: no-store` and `X-Partage: 1`
(the editor uses it to tell the service from a captive portal). CORS is limited to the origins of
`ORIGINES`.

Every error has a JSON body, `{"erreur": "<reason>"}`:

| Status | `erreur`           | Meaning                                                                       |
| ------ | ------------------ | ----------------------------------------------------------------------------- |
| 400    | `invalide`         | Malformed number or fingerprint, or fewer than 29 bytes                       |
| 403    | `refuse`           | Missing or wrong deletion token                                               |
| 404    | `absente`          | No such copy (or expired), or unknown route                                   |
| 405    | `methode`          | Method not allowed                                                            |
| 409    | `pris`             | Number already taken by another copy                                          |
| 410    | `supprimee`        | Copy deleted                                                                  |
| 413    | `trop-gros`        | More than 1 MiB                                                               |
| 429    | `trop-de-demandes` | Rate per minute of the address: try again a minute later                      |
| 429    | `trop-a-la-fois`   | Too many requests of the address in progress: try again shortly               |
| 429    | `quota-jour`       | Bytes created by the address today: no creation before the next day (UTC)     |
| 503    | `comptage`         | The store has not been counted yet (service just woken up): try again shortly |
| 503    | `occupe`           | Too many requests in progress in the whole service: try again shortly         |
| 503    | `indisponible`     | Failure of the store, or any other internal one                               |
| 507    | `plein`            | Quota of the service reached, for the day or in all                           |

When the service wakes up, a creation waits for the count of the store for at most 6 s, before its body
is read, then answers 503 `comptage` if the count is not over. Other requests never wait for it.

## Format of a copy

`0x01 | nonce (12 bytes) | AES-256-GCM(deflate-raw(JSON v1))`, authenticated with `0x01 | id`.
Keys and number are derived from the slug with HKDF-SHA-256: see
[`packages/partage/src/chiffrement.mjs`](../../packages/partage/src/chiffrement.mjs), the only
definition. The service only checks the size (29 bytes at least, 1 MiB at most).

## Lease

A copy is kept at least one year after its last opening. On a read, an object older than 30 days is
rewritten as is (conditional write, so that a copy deleted meanwhile does not come back). The reader
waits for that for at most 2 s; a failure is logged and changes nothing for the reader. A lifecycle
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
| `CREATIONS`                                                   | `ouvertes`                 | `fermees`: every creation is refused (507 `plein`); reads and deletions go on                                      |

An error names the variable, never its value.

## Logs

The complete list of the lines that the service writes:

| Line                                                     | When                                                                                                                                                                        |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ATTENTION : stockage en mémoire, …`                     | Start with `STOCKAGE=memoire`: everything is lost at stop                                                                                                                   |
| `service démarré, port <port>`                           | The service listens                                                                                                                                                         |
| `service arrêté`                                         | Clean stop                                                                                                                                                                  |
| `créations fermées : lectures et suppressions seulement` | `CREATIONS=fermees`, at the start                                                                                                                                           |
| `démarrage impossible : <reason>`                        | Wrong configuration (name of the variable) or port already taken; the process ends with code 1                                                                              |
| `stockage en panne : <operation>, <status>`              | A call to the store failed. Operation: `creer`, `lire`, `remplacer`, `lister`. Status: HTTP status, `reseau`, `delai` (10 s), `reponse` (unusable), `seau absent`, `erreur` |
| `erreur interne : <type>`                                | Any other failure while answering: only the type of the error                                                                                                               |

## Run locally

```bash
npm ci
STOCKAGE=memoire node apps/partage/src/principal.mjs
curl -s localhost:8080/sante
```

To call it from the editor served by Vite, allow its origin as well:
`ORIGINES=http://localhost:5173` (the address that `npm run dev` prints, without the final `/`).

Tests: `npm test` at the root. Image and store contract, with Docker, curl and node (builds the
image, starts a test S3 store and the service, tries both, then removes the containers, their volume and the
network; the image `steami-partage:essai` and the image of the test store stay):

```bash
apps/partage/scripts/essai-image.sh
```

The CI runs the same script. The image is built from the root of the repository
(`docker build -f apps/partage/Dockerfile .`): Node 26.15.0 on Alpine pinned by digest, no root user,
`aws4fetch` at the version and integrity of `package-lock.json` as only dependency.

## Limits

Thresholds are in `src/limites.mjs` and `src/places.mjs`.

- 1 MiB per copy; per address, 60 creations and 300 reads per minute and 50 MiB created per day; for the
  whole service, 200 MiB created per day and 10 GiB in all.
- An object counts for **8 KiB at least** in all the byte limits, deletion marks included: they bound the
  number of objects too (6,400 creations per day for one address, 25,600 for the service, about 1.3
  million objects in all).
- At most 30 requests in progress at once (20 per address): they bound the memory of the instance
  (197 MB at most measured out of 256, with 30 uploads of 1 MiB finishing together; 50 were too many).
- An IPv6 address counts through its `/64` prefix: a whole prefix shares its quotas, and so does a
  school behind one address.
- The counters per address are in memory: they are lost when the instance sleeps or restarts. The
  totals of the service are recounted at start by listing the bucket, then once a day while the
  instance runs: deleted and expired copies leave the total at that moment only. A script can
  fill the quota of the day: creations stop, reads continue.
- One instance at most. A billing alert warns, it does not stop spending: the single instance and
  the 10 GiB ceiling are what bound the cost.

## Removing a reported copy

With the link that was reported, from a clone of the repository (Node as in the CI), with the `S3_*`
variables of the service:

```bash
npm ci
node apps/partage/scripts/supprimer.mjs '<link>'
```

The script derives the number, asks for confirmation, deletes the content and leaves the empty mark.
Without the link nothing can be read or found.

## Opening the service

The service was opened on 2026-12-19. The DPO has since agreed with the conditions kept here (step 15).
The whole list stays here to open the service again elsewhere: each step needs an explicit agreement
(account, spending, DNS). The editor is opened last, once the service has been tried and the information
page is final. In this order:

1. **Account and project** at Scaleway, in the region **Paris (`fr-par`)**. Create a dedicated
   project.
2. **Billing alert** on that project. It warns, it does not stop spending.
3. **Bucket**: Object Storage, `fr-par`, **private**, **without versioning**.
4. **Lifecycle rule**: prefix `copies/`, expiration after **395 days**.
5. **API key** limited to that bucket (a dedicated IAM application and policy), nothing else. The
   service and `supprimer.mjs` **read**, **write** and **list** objects; they never delete one (a
   deletion writes an empty mark). Only `essai-stockage.mjs` (step 6) **deletes** objects, its own.
   Better: give the key of the service the first three only, and make a separate temporary key with the
   four for the trial, erased right after it. At Scaleway, an IAM rule can be limited to a project, not
   to a bucket: hence the dedicated project, which holds this bucket only. Permission sets:
   `ObjectStorageObjectsRead` (it also lists) and `ObjectStorageObjectsWrite`, plus
   `ObjectStorageObjectsDelete` for the trial only. Choose that project as the preferred one of the
   keys. New permissions can take 5 minutes to apply.
6. **Trial of the real bucket**: from a clone of the repository, after `npm ci`, with the `S3_*`
   variables of the bucket and the temporary key, `node apps/partage/scripts/essai-stockage.mjs` must
   print `conforme`. Otherwise, do not go on.
7. **Publish the image**: run the workflow `image-partage` from `main` (Actions tab). It tries the image
   and pushes `ghcr.io/steamicc/steami-partage:AAAA.MM.N`. The first publication was refused once by the
   registry (`denied`), then passed when run again, without any change. **To verify** at the second one:
   that the workflow can list the versions and chooses the next `N`. The package must be public, as it
   was from the start: the container platform pulls it without an account.
8. **Container** (serverless containers): the image of step 7, **0.14 vCPU, 256 MB**, minimum **0**,
   maximum **1** instance, concurrency **30** (the number of places of the service), the `S3_*`
   variables (secret key as a secret), `ORIGINES` set to
   `https://python.steami.cc,https://makecode.steami.cc` (the two editors). Port **8080**, public access,
   HTTPS connections only. `GET /sante` must answer `{"pret": true}`; if it stays `false`, the service
   cannot list the bucket: see the line `stockage en panne` of the logs. Create, read and delete a copy
   too: a key that cannot write shows only there.
9. **Logs** kept **1 day**. What the platform adds to them on its own can only be checked once there
   has been traffic: see step 13.
10. **Client address**: check that the gateway sets `X-Real-IP` itself and replaces what the client
    sends. At Scaleway it does: 330 reads in a minute, with changing forged addresses, were stopped
    after 300. Elsewhere, try the same; if it fails, change `ENTETE_IP` or stop here.
11. **DNS**: name `partage.steami.cc` towards the container, with its certificate. Check
    `GET https://partage.steami.cc/sante`.
12. **Trial from a local build**, never from the public editor. Write a setting file outside the
    repository, with the four fields of step 16, then, at the root of a clone after `npm ci`:

    ```bash
    PARTAGE_REGLAGE=/path/to/setting.json EDITEUR_SORTIE=dist-partage npm run build -w apps/editor
    npm run preview -w apps/editor -- --outDir dist-partage
    ```

    Add the origin that the preview prints (`http://localhost:4173`) to the `ORIGINES` of the container,
    **for this trial only**, after those of the two editors. Create a link, open it in a
    private window, delete it from the dialog, and remove another one with `supprimer.mjs`.

13. **Check the bucket and the logs of the platform**. In the bucket: the copies, and an empty mark for
    each deletion. In the logs, what the platform writes on its own (requests, addresses, paths); the
    service itself writes no address and no copy number. Seen at Scaleway: the logs of the container
    hold the lines of the service only; the access log of the bucket holds the number of the copy and
    the address of the container, not the one of the client (but the address of the computer that runs
    `supprimer.mjs`). The information page says that the logs of the host can hold the IP address and
    the number of the copy, never the link nor the program: if the real logs differ, turn off what is
    too much, or correct that sentence in `packages/partage/src/page.mjs`.
14. **Remove the localhost origin** from `ORIGINES` (the two editors stay), and check that the local build
    is refused.
15. **Opinion of the DPO** on the processing (hosting in France, no account, no cookie, addresses
    seen during a request) and on the **final** information page (`partage-et-donnees.html` of the local
    build, with the corrections of step 13).
16. **Pin the service in the editor**: fill `apps/editor/epinglage/partage.json`. Until then the
    feature stays off. Its fields: `adresse`, the origin of the service from step 11 (for instance
    `https://partage.steami.cc`: https, no final `/`, no path); `responsable`, the name of the data
    controller, shown on the information page; `contact`, an e-mail address (or an https address)
    for questions and deletion requests, shown there too; `joursJournaux`, how many days the
    technical logs of the host are kept (a whole number from 1 to 365, from step 9). All four are
    filled together (the build fails and names the empty one); all four `null` means closed. When it is
    open, the build also emits the page `partage-et-donnees.html`.

    Do it in a pull request whose squash title starts with `feat(editor):` or `fix(editor):`: merging it
    releases and deploys the editor. A `chore` or a `docs` deploys nothing. Merge it **outside class
    hours**.

17. **Last check online**, right after the deployment: on <https://python.steami.cc>, create a link, open
    it in a private window, delete it, and read the information page.

## Watching the service

The workflow `surveiller-partage` runs `scripts/surveiller.mjs` twice a day. It checks that the service
answers, reads its store, accepts the two editors (python.steami.cc and makecode.steami.cc), and that its certificate has 14 days left at least. It creates
nothing, so it does not see a key that can no longer write. When it fails, GitHub writes to the last person who
changed its schedule. Then look at the state and the logs of the container ([Logs](#logs)).

## Updating the service

Merging a change never updates the service: the container keeps the exact image that it names. Update it when
something that goes into the image changes (`apps/partage/src`, the `Dockerfile`, `aws4fetch`), in particular
after the pull requests of Dependabot for Node. The `scripts/` and this notice are not in the image.

1. Merge the change, with a green CI.
2. Run the workflow `image-partage` from `main` (Actions tab). It tries the image, then publishes the next
   `ghcr.io/steamicc/steami-partage:AAAA.MM.N`; its summary gives the exact name.
3. **Outside class hours**, replace the image of the container by this one at Scaleway, and deploy. Leave the
   variables as they are.
4. Run the workflow `surveiller-partage`, then create, open and delete a link on <https://python.steami.cc>:
   only this shows that the service can write.

If something is wrong, put the previous version back in the container: the former images stay published. The
copies are in the bucket: neither an update nor a return touches them. The counters of the limits start again
from zero, as at each start.

## Going back

Two ways, from the lighter one. Both outside class hours if it can wait. MakeCode uses the same service: the
first way stops its creations too, and the second one has its own setting there, `pxt-steami/editor/sharing.json`
of [makecode-steami](https://github.com/steamicc/makecode-steami).

- **Stop only the creations**, when that is enough (cost, abuse): set `CREATIONS` to `fermees` in the
  variables of the container, which needs neither a new image nor a pull request. Every creation is then
  refused with 507 `plein`, and the editor offers the long link instead. The links already given still
  open, and their copies can still be deleted.
- **Close the sharing**: set the four fields of `apps/editor/epinglage/partage.json` back to `null`, in a pull request
  with a `fix(editor):` title (step 16). The editor offers the long link again, but this also:
  - stops the opening of the short links **already given**, in lessons for instance;
  - hides the list of the copies and their deletion: nobody can delete a copy from the editor any more;
  - removes the information page, and the contact with it, while the copies **stay stored** until they
    expire (395 days at most after their last renewal) or are deleted.

  So publish the contact somewhere else first (the wiki, for instance), and keep answering the deletion
  requests with `supprimer.mjs`, which works without the container. Then scale the container to 0. To
  erase all the copies at once, delete the bucket.
