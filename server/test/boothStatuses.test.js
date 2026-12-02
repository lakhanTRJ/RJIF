import test from 'node:test';
import assert from 'node:assert/strict';
import { boothStatusAfterEdit } from '../src/serviceProviderRules.js';
test('company assignment books booths of every tier and clearing restores unlinked availability', () => {
  for (const tier of ['blue', 'green', 'orange', 'purple']) {
    assert.equal(boothStatusAfterEdit({ tier, status: 'available' }, 'Zoho'), 'booked');
    assert.equal(
      boothStatusAfterEdit({ tier, status: 'booked' }, ''),
      ['orange', 'purple'].includes(tier) ? 'sponsor' : 'available',
    );
  }
});
test('clearing the label cannot release an active booking or change its payment status', () => {
  for (const status of ['booked', 'reserved'])
    assert.equal(boothStatusAfterEdit({ tier: 'green', status, active_booking_id: 42 }, ''), status);
});
