import test from 'node:test';
import assert from 'node:assert/strict';
import { requirePositiveAwardFee } from '../src/productLimits.js';
test('awards standard fee can be restored to 50000 rupees but cannot be changed to zero', () => {
  assert.doesNotThrow(() => requirePositiveAwardFee('award_fee', 5000000));
  for (const price of [0, -1, NaN, Infinity, 1.5])
    assert.throws(() => requirePositiveAwardFee('award_fee', price), { status: 422 });
  assert.doesNotThrow(() => requirePositiveAwardFee('delegate_pass', 0));
});
