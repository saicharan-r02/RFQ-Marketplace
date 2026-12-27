import { test } from 'node:test';
import assert from 'node:assert/strict';
import { floorCeiling, rankQuotes, slabValue, vsTarget } from './rank.js';

const q = (id, price, deliveryDays, status = 'PENDING') => ({ id, price, deliveryDays, status });
const ids = (list) => list.map((x) => x.id);

const bids = [q(1, 100, 30), q(2, 140, 10), q(3, 105, 14)];

test('price only puts the cheapest first', () => {
    assert.deepEqual(ids(rankQuotes(bids, 100)), [1, 3, 2]);
});

test('speed only puts the fastest first', () => {
    assert.deepEqual(ids(rankQuotes(bids, 0)), [2, 3, 1]);
});

test('a balanced view rewards the bid that is good at both', () => {
    assert.equal(rankQuotes(bids, 60)[0].id, 3);
});

test('the winner leads and rejected bids go last, whatever their price', () => {
    const list = [q(1, 50, 5, 'REJECTED'), q(2, 90, 9, 'ACCEPTED'), q(3, 70, 7)];
    assert.deepEqual(ids(rankQuotes(list, 100)), [2, 3, 1]);
});

test('ranking does not change the list it was given, and copes with none', () => {
    const copy = [...bids];
    rankQuotes(bids, 0);
    assert.deepEqual(bids, copy);
    assert.deepEqual(rankQuotes([], 50), []);
});

test('difference against the budget', () => {
    assert.equal(vsTarget(90, 100).text, '10.0% under');
    assert.equal(vsTarget(112.5, 100).text, '12.5% over');
    assert.equal(vsTarget(112.5, 100).over, true);
    assert.equal(vsTarget(100, 100).text, 'On budget');
    assert.equal(vsTarget(100, null), null);
});

test('slab sizes are round numbers and keep towers readable', () => {
    for (const max of [7, 940, 8500, 15000, 47900, 1_250_000]) {
        const slab = slabValue(max);
        assert.ok(max / slab <= 10.01 && max / slab >= 3.9, `${max} gives ${max / slab} slabs`);
    }
    assert.equal(slabValue(45000), 5000);
    assert.equal(slabValue(0), 1);
});

test('the ceiling covers both the budget and the dearest bid', () => {
    assert.equal(floorCeiling(bids, 80), 140);
    assert.equal(floorCeiling(bids, 500), 500);
    assert.equal(floorCeiling([], null), 1);
});
