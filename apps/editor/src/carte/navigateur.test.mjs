import assert from 'node:assert/strict';
import test from 'node:test';
import { etatNavigateur, webusbDisponible } from './navigateur.mjs';

test('without navigator.usb, the board is out of reach', () => {
  assert.equal(webusbDisponible({}), false);
  assert.equal(webusbDisponible(undefined, true), false);
});

test('with navigator.usb, the board can be reached', () => {
  assert.equal(webusbDisponible({ usb: {} }), true);
});

test('in a frame, USB is forbidden', () => {
  assert.equal(webusbDisponible({ usb: {} }, false), false);
  assert.equal(etatNavigateur({ usb: {} }, false), 'iframe');
  assert.equal(etatNavigateur({}, false), 'absent');
});
