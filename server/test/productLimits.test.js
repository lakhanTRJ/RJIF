import test from 'node:test';
import assert from 'node:assert/strict';
import { numberInputValue } from '../../client/src/inputValues.js';
import { optionalProductLimit } from '../src/productLimits.js';
test('clearing a numeric admin field preserves blank rather than turning it into zero', () => {
  assert.equal(numberInputValue(''), '');
  assert.equal(numberInputValue('  '), '');
  assert.equal(numberInputValue('0'), 0);
  assert.equal(numberInputValue('162'), 162);
  assert.equal(optionalProductLimit(numberInputValue('')), null);
});
test('optional inventory and redemption limits accept blank and positive integers without silently coercing invalid values', () => {
  for (const value of ['', null, undefined, '  ']) assert.equal(optionalProductLimit(value), null);
  for (const value of [1, 162, '162']) assert.equal(optionalProductLimit(value), Number(value));
  for (const value of [0, -1, 1.5, 'invalid', Infinity, 2147483648])
    assert.throws(() => optionalProductLimit(value, 'Inventory limit'), { status: 422 });
});
