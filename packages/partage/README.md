# @steamicc/partage

Encrypted short links to the projects of the STeaMi editors, [MicroPython](https://python.steami.cc)
and [MakeCode](https://makecode.steami.cc): `<address of the editor>#p=<22 characters>`. A project is
encrypted in the browser, and the service [`partage.steami.cc`](../../apps/partage) keeps a copy that it
cannot read.

No text and no React here, but the information page: each editor shows its own dialog. What the
functions take and give is written above each of them.

| Import        | What it does                                                                                    |
| ------------- | ----------------------------------------------------------------------------------------------- |
| `operations`  | `creerPartage`: creates, lists and deletes the copies of the projects                           |
| `ouverture`   | `creerOuverture`: follows the short link of the address, up to its project                      |
| `copies`      | `ouvrirCopies`: the links that this browser created, with what deletes their copies (IndexedDB) |
| `service`     | `creerClient`: the requests to the service, their delays and their new tries                    |
| `lien`        | the address of a copy, and what an address holds                                                |
| `chiffrement` | the format of a copy, the number and the key that come from a link: the only definition         |
| `compression` | `comprimer`, `decomprimer` with a bound, and `ErreurFormat`                                     |
| `page`        | the information page, in French and in English                                                  |
| `base`        | opens a base of the browser                                                                     |

## The format of a project

Each editor gives its own, and opens only its own:

```js
import { creerPartage } from '@steamicc/partage/operations';
import { ouvrirCopies } from '@steamicc/partage/copies';
import { creerClient } from '@steamicc/partage/service';

const partage = creerPartage({
  client: creerClient({ adresse: 'https://partage.steami.cc' }),
  ouvrir: () => ouvrirCopies(),
  format: {
    compresser: async (projet) => octets, // ErreurFormat 'trop-grand' when it cannot be shared
    lire: async (octets) => ({ projet }), // ErreurFormat when it cannot be opened
  },
});
const { copie, code } = await partage.creer({ id, etiquette, ...projet });
```

The service accepts the origins of its variable `ORIGINES` only: see its
[notice](../../apps/partage/README.md).
