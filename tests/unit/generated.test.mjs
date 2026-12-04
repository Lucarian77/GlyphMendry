import assert from 'node:assert/strict';
import test from 'node:test';
import { apply, createRevision, plan, scan } from '../../src/core/unicode/index.ts';

const atoms = ['a\u00a0b', 'c\u00a0d', 'é\u00a0f', 'a\u00a0😀', 'a\u0301',
  '\u200b', '\u2068x\u2069', '\ud800', '\udc00', '\r\n', '\r', '\n',
  '10\u00a0kg', '\u{e007f}', '한글', '👩🏽\u200d💻', '\u00ad', '\ufeff'];

function randomSequence(seed) {
  let state = seed;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return state >>> 0;
  };
}

for (const seed of [0x6d656e64, 0x474c5950]) {
  test(`generated determinism and exact preservation, seed 0x${seed.toString(16)}`, () => {
    const next = randomSequence(seed);
    for (let i = 0; i < 300; i += 1) {
      let text = '';
      const eligibleProse = [];
      const protectedSpans = [];
      const expectedSelected = [];
      const count = next() % 60;
      for (let j = 0; j < count; j += 1) {
        const atomIndex = next() % atoms.length;
        const atom = atoms[atomIndex];
        const start = text.length;
        const end = start + atom.length;
        const eligible = (next() & 1) === 0;
        const protect = (next() & 1) === 0;
        const select = (next() & 1) === 0;
        if (eligible) eligibleProse.push({ start, end });
        if (protect) protectedSpans.push({ start, end, kind: 'other' });
        if (atomIndex < 2 && eligible && !protect && select) expectedSelected.push(start + 1);
        text += atom + ' ';
      }
      const message = `seed 0x${seed.toString(16)}, case ${i}, synthetic input ${JSON.stringify(text)}`;
      const revision = createRevision(text, { profile: 'prose', eligibleProse, protectedSpans });
      const result = scan(revision);
      assert.deepEqual(result, scan(revision), message);
      assert.equal(result.status, 'complete', message);
      const selectedIds = expectedSelected.map((offset) => `no-break-space@${offset}`);
      const approved = plan(revision, result, selectedIds);
      assert.equal(approved.ok, true, message);
      assert.deepEqual(approved, plan(revision, result, [...selectedIds].reverse()), message);
      const applied = apply(revision, approved.value);
      assert.equal(applied.ok, true, message);
      assert.equal(applied.value.appliedCount, expectedSelected.length, message);
      assert.equal(revision.text, text, message);
      const selectedOffsets = new Set(expectedSelected);
      assert.equal(applied.value.revision.text.length, text.length, message);
      for (let offset = 0; offset < text.length; offset += 1) {
        assert.equal(applied.value.revision.text.charCodeAt(offset), selectedOffsets.has(offset) ? 32 : text.charCodeAt(offset), message);
      }
      assert.deepEqual(apply(applied.value.revision, approved.value), { ok: false, reason: 'stale-plan' }, message);
      const repeated = plan(applied.value.revision, applied.value.remaining, selectedIds);
      if (selectedIds.length) assert.deepEqual(repeated, { ok: false, reason: 'unknown-finding' }, message);
      else assert.equal(apply(applied.value.revision, repeated.value).value.revision.text, text, message);
    }
  });
}
