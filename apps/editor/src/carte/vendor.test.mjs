import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// sha256 of static/vendor/dapjs-2.3.0/dap.umd.js in the STeaMi wiki: the
// editor serves the very same DAP.js 2.3.0 (MIT, see LICENSE-dapjs).
const SHA256_DAPJS_WIKI = '1c70fd5175a7bfc5a967550ae582e5ec94fe935c1395a7b1355c61d5bc7db3f1';

test('the vendored DAP.js is a byte-for-byte copy of the one of the wiki', async () => {
  const octets = await readFile(new URL('../../public/vendor/dap.umd.js', import.meta.url));
  assert.equal(createHash('sha256').update(octets).digest('hex'), SHA256_DAPJS_WIKI);
});

test('the license of DAP.js is served beside it', async () => {
  const licence = await readFile(
    new URL('../../public/vendor/LICENSE-dapjs', import.meta.url),
    'utf8',
  );
  assert.match(licence, /The MIT License/);
  assert.match(licence, /Copyright \(c\) Arm Limited 2018/);
});
