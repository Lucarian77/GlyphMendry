import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reviewRange } from '../../app/presentation.mjs';

test('R1 exact UTF-16 slice preserves repeated occurrences and presents controls as text', () => {
  const input = 'a\u00a0b\r\na\u00a0b\u202e';
  assert.deepEqual(reviewRange(input, 5, 9), { start: 5, end: 9, displayed: 'a\u00a0b[\\u202e]' });
  assert.deepEqual(reviewRange(input, 0, 5), { start: 0, end: 5, displayed: 'a\u00a0b\r\n' });
});

test('R1 range rejects empty, reversed, fractional, absent and split scalar or CRLF boundaries', () => {
  const input = 'x\r\n😀a\u00a0b';
  for (const [start, end] of [[2, 3], [0, 2], [4, 5], [0, 4], [1, 1], [3, 1], [0.5, 3], [-1, 3], [0, NaN], [0, 20]]) {
    assert.equal(reviewRange(input, start, end), null, `range [${start}, ${end})`);
  }
});

test('R1 never extends scope past the first 4096 UTF-16 units or its preceding safe boundary', () => {
  const prefix = 'x'.repeat(4095);
  for (const suffix of ['😀a\u00a0b', '\r\na\u00a0b']) {
    const input = prefix + suffix;
    assert.equal(reviewRange(input, 0, 4095).displayed, prefix);
    assert.equal(reviewRange(input, 0, 4096), null);
    assert.equal(reviewRange(input, 4097, input.length), null);
  }
  assert.equal(reviewRange(prefix + 'x\u00a0b', 0, 4096).end, 4096);
});
