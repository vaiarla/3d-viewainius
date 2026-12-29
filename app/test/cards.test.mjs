// Floating cards: the free place nearest to where a card is wanted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { near, GAP, EDGE } from '../viewer/cards.js';

const card = (x, y, w = 240, h = 100) => ({ x, y, w, h }), at = r => r && [r.x, r.y];
const apart = (a, b) => a.x >= b.x + b.w + GAP - 1 || b.x >= a.x + a.w + GAP - 1 || a.y >= b.y + b.h + GAP - 1 || b.y >= a.y + a.h + GAP - 1;

test('a free place is kept, a taken one gives the nearest free one beside it', () => {
  assert.deepEqual(at(near(card(300, 200), [], 1200, 700)), [300, 200]);
  const other = card(12, 12, 240, 200);
  assert.deepEqual(at(near(card(20, 180), [other], 1200, 700)), [20, 212 + GAP], 'under it');
  assert.deepEqual(at(near(card(220, 40), [other], 1200, 700)), [252 + GAP, 40], 'beside it');
});
test('stays inside the area, and says when nothing is free', () => {
  assert.deepEqual(at(near(card(2000, 2000), [], 1200, 700)), [1200 - EDGE - 240, 700 - EDGE - 100]);
  assert.equal(near(card(0, 0, 240, 100), [card(12, 12, 276, 176)], 300, 200), null);
  assert.equal(near(card(0, 0, 400, 100), [], 300, 200), null, 'wider than the area');
});
test('never covers a card, wherever it is dropped', () => {
  const taken = [card(12, 12, 240, 230), card(12, 250, 240, 160), card(12, 418, 240, 80), card(900, 12, 280, 600), card(400, 640, 420, 40)];
  for (let x = -50; x < 1250; x += 65) for (let y = -50; y < 750; y += 55) {
    const r = near(card(x, y, 300, 120), taken, 1200, 700); assert.ok(r, `${x},${y}`); assert.ok(taken.every(o => apart(r, o)), `${x},${y} -> ${at(r)}`);
  }
});
