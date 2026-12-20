import assert from 'node:assert/strict';
import { test } from 'node:test';
import { estWebKit } from './curseur.mjs';

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
const KIT = 'AppleWebKit/605.1.15 (KHTML, like Gecko)';

test('Safari and the browsers of an iPhone are WebKit, Chrome, Edge and Firefox are not', () => {
  assert.equal(estWebKit(`${MAC} ${KIT} Version/26.0 Safari/605.1.15`), true);
  assert.equal(
    estWebKit(
      `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) ${KIT} CriOS/140 Safari/604.1`,
    ),
    true,
  );
  const chrome = `${MAC} AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36`;
  assert.equal(estWebKit(chrome), false);
  assert.equal(estWebKit(`${chrome} Edg/140.0.0.0`), false);
  assert.equal(
    estWebKit('Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0'),
    false,
  );
  assert.equal(estWebKit(''), false);
});
