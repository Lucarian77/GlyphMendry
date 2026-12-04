import assert from 'node:assert/strict';
import test from 'node:test';
import { apply, createRevision, limits, maxContextSpans, plan, scan, validatePlan } from '../../src/core/unicode/index.ts';
import { approvedEditsAreValid } from '../../src/core/unicode/engine.ts';

const successful = (result) => {
  assert.equal(result.ok, true, result.reason);
  return result.value;
};
const failed = (result, reason) => assert.deepEqual(result, { ok: false, reason });
const prose = (text, options = {}) => createRevision(text, {
  profile: 'prose', eligibleProse: [{ start: 0, end: text.length }], ...options,
});
const issue = (revision, ...indices) => {
  const inspection = scan(revision);
  return successful(plan(revision, inspection, indices.map((index) => inspection.findings[index].id)));
};

test('findings include precise offsets, UTF-16 columns and counts across CRLF, CR and LF', () => {
  const text = '\u200b😀\u00a0\r\n\u202f\r\ud800\n\u{e0100}';
  const result = scan(createRevision(text));
  assert.deepEqual(result.findings.map(({ value, start, end, line, columnUtf16 }) => [
    value, start, end, line, columnUtf16,
  ]), [
    [0x200b, 0, 1, 1, 1],
    [0xa0, 3, 4, 1, 4],
    [0x202f, 6, 7, 2, 1],
    [0xd800, 8, 9, 3, 1],
    [0xe0100, 10, 12, 4, 1],
  ]);
  assert.equal(result.inputCodeUnits, 12);
  assert.equal(result.scalarCount, 9);
  assert.equal(result.isolatedSurrogateCount, 1);
});

test('adjacent high and low code units form a scalar, isolated units remain unchanged', () => {
  const revision = createRevision('\ud800\udc00\udc00x\udbff');
  const result = scan(revision);
  assert.equal(result.scalarCount, 2);
  assert.equal(result.isolatedSurrogateCount, 2);
  assert.deepEqual(result.findings.map(({ value, start, end }) => [value, start, end]), [
    [0xdc00, 2, 3], [0xdbff, 4, 5],
  ]);
  assert.equal(successful(apply(revision, issue(revision))).revision.text, revision.text);
});

test('leading FEFF in a string and interior FEFF both remain report-only', () => {
  const revision = createRevision('\ufeffx\ufeffy');
  const result = scan(revision);
  assert.deepEqual(result.findings.map(({ start, review }) => [start, review]), [[0, 'report-only'], [2, 'report-only']]);
  assert.equal(successful(apply(revision, issue(revision))).revision.text, revision.text);
});

test('only selected eligible NBSPs change, while original text and other findings remain', () => {
  const revision = prose('A\u00a0cat\r\nA\u00a0cat\rD\u00a0dog\n\u202f');
  const result = scan(revision);
  const selected = issue(revision, 2, 0);
  assert.deepEqual(selected, issue(revision, 0, 2));
  assert.deepEqual(selected.edits.map(({ start, end, replacementCodeUnit }) => [start, end, replacementCodeUnit]), [
    [1, 2, 32], [14, 15, 32],
  ]);
  assert.equal(successful(validatePlan(revision, selected)), selected);
  const applied = successful(apply(revision, selected));
  assert.equal(applied.revision.text, 'A cat\r\nA\u00a0cat\rD dog\n\u202f');
  assert.equal(revision.text, 'A\u00a0cat\r\nA\u00a0cat\rD\u00a0dog\n\u202f');
  assert.equal(applied.appliedCount, 2);
  assert.deepEqual(applied.remaining.findings.map(({ value, start }) => [value, start]), [[0xa0, 8], [0x202f, 19]]);
  failed(apply(applied.revision, selected), 'stale-plan');
  failed(plan(applied.revision, applied.remaining, [result.findings[0].id]), 'unknown-finding');
  const second = successful(apply(applied.revision, issue(applied.revision)));
  assert.equal(second.revision.text, applied.revision.text);
  assert.equal(second.appliedCount, 0);
});

for (const profile of ['inspect-only', 'source-code', 'markdown']) {
  test(`${profile} preserves every occurrence even with eligible range supplied`, () => {
    const revision = prose('a\u00a0b', { profile });
    const result = scan(revision);
    assert.equal(result.findings[0].review, 'profile');
    failed(plan(revision, result, [result.findings[0].id]), 'ineligible-finding');
  });
}

test('prose without a covering attestation and NBSP at edges fail closed', () => {
  for (const revision of [
    createRevision('a\u00a0b', { profile: 'prose' }),
    prose('a\u00a0b', { eligibleProse: [{ start: 0, end: 2 }] }),
    prose('a\u00a0b', { eligibleProse: [{ start: 1, end: 3 }] }),
    prose('a\u00a0b', { eligibleProse: [{ start: 0, end: 1 }, { start: 1, end: 3 }] }),
    prose('\u00a0a'),
    prose('a\u00a0'),
  ]) {
    const result = scan(revision);
    assert.equal(result.findings[0].review, 'outside-attested-prose');
    failed(plan(revision, result, [result.findings[0].id]), 'ineligible-finding');
  }
});

test('non-ASCII letters, digits, whitespace, punctuation and marks adjacent to NBSP fail closed', () => {
  for (const text of ['é\u00a0a', 'a\u00a0é', '١\u00a0kg', '10\u00a0kg', 'a\u00a0!', 'a\u00a0 z',
    'a\u0301\u00a0b', 'a\u00a0\u0301b', '😀\u00a0b', 'a\u00a0👩\u200d💻', 'a\u00a0\u200fb']) {
    const revision = prose(text);
    const result = scan(revision);
    const finding = result.findings.find(({ value }) => value === 0xa0);
    assert.equal(finding.review, 'adjacency', JSON.stringify(text));
    failed(plan(revision, result, [finding.id]), 'ineligible-finding');
  }
});

for (const kind of ['code', 'markdown', 'url', 'citation', 'identifier', 'math', 'typography', 'shaping', 'bidi', 'other']) {
  test(`explicit ${kind} protection overrides attested prose across adjacent code units`, () => {
    const revision = prose('aa\u00a0bb', { protectedSpans: [{ start: 1, end: 2, kind }] });
    const result = scan(revision);
    assert.equal(result.findings[0].review, 'protected-context');
    failed(plan(revision, result, [result.findings[0].id]), 'ineligible-finding');
  });
}

test('sorted, copied context remains independent of caller mutations and respects half-open ranges', () => {
  const second = { start: 4, end: 7 };
  const eligibleProse = [second, { start: 0, end: 3 }];
  const exclusion = { start: 3, end: 4, kind: 'math' };
  const protectedSpans = [exclusion];
  const revision = prose('a\u00a0b c\u00a0d', { eligibleProse, protectedSpans });
  second.end = 5;
  exclusion.end = 7;
  assert.throws(() => { revision.context.eligibleProse[1].end = 5; }, TypeError);
  assert.throws(() => { revision.context.protectedSpans.push(exclusion); }, TypeError);
  assert.throws(() => { revision.text = ''; }, TypeError);
  assert.equal(successful(apply(revision, issue(revision, 0, 1))).revision.text, 'a b c d');
});

test('context rejects invalid profile, types, lengths, coordinates, overlaps and split surrogate pairs', () => {
  const text = 'a😀b';
  for (const span of [null, {}, { start: -1, end: 3 }, { start: 0.5, end: 3 },
    { start: 0, end: 3.5 }, { start: 2, end: 3 }, { start: 0, end: 2 },
    { start: 1, end: 5 }, { start: 1, end: 1 }, { start: 3, end: 1 }, { start: 0, end: Infinity }]) {
    assert.throws(() => prose(text, { eligibleProse: [span] }), /Invalid context span/);
  }
  assert.throws(() => prose(text, { profile: 'unknown' }), /Unknown inspection profile/);
  assert.throws(() => prose(text, { eligibleProse: 'not a list' }), /Invalid context lists/);
  assert.throws(() => prose(text, { protectedSpans: null }), /Invalid context lists/);
  assert.throws(() => prose(text, { protectedSpans: [{ start: 1, end: 3, kind: 'unrecognized' }] }), /Unknown protection kind/);
  assert.throws(() => prose(text, { eligibleProse: [{ start: 0, end: 3 }, { start: 1, end: 4 }] }), /Overlapping/);
  assert.throws(() => prose(text, { eligibleProse: Array(maxContextSpans + 1) }), /Context span limit/);
  assert.throws(() => createRevision(123), /Revision text must be a string/);
  assert.throws(() => scan({ text }), /Unknown revision/);
  assert.doesNotThrow(() => prose(text, { eligibleProse: [{ start: 1, end: 3 }] }));
});

test('invalid selections are rejected as a whole', () => {
  const revision = prose('a\u00a0b \u200b');
  const result = scan(revision);
  const [eligible, report] = result.findings;
  failed(plan(revision, result, [eligible.id, eligible.id]), 'duplicate-selection');
  failed(plan(revision, result, [eligible.id, report.id]), 'ineligible-finding');
  failed(plan(revision, result, [eligible.id, 'unknown']), 'unknown-finding');
  failed(plan(revision, result, [eligible.id, 9]), 'invalid-selection');
  failed(plan(revision, result, 'no-break-space@1'), 'invalid-selection');
  failed(plan(revision, result, Array(limits.findings + 1)), 'invalid-selection');
  assert.equal(revision.text, 'a\u00a0b \u200b');
});

test('public gates reject foreign scans, forged plans and same-text revisions of different identity', () => {
  const text = 'a\u00a0b c\u00a0d';
  const revision = prose(text);
  const result = scan(revision);
  const approved = issue(revision, 0, 1);
  for (const different of [prose(text), createRevision(text), prose(text, { eligibleProse: [{ start: 0, end: 3 }] }),
    prose(text, { protectedSpans: [{ start: 0, end: 3, kind: 'code' }] }), prose('X\u00a0b c\u00a0d')]) {
    failed(plan(different, result, []), 'foreign-scan');
    failed(apply(different, approved), 'stale-plan');
  }
  failed(plan(revision, structuredClone(result), []), 'foreign-scan');
  for (const candidate of [null, 42, 'plan', undefined, structuredClone(approved),
    JSON.parse(JSON.stringify(approved)), { ...approved, catalogueVersion: '0.0.0' },
    { ...approved, edits: [{ ...approved.edits[0], replacementCodeUnit: 0 }] }]) {
    failed(apply(revision, candidate), 'foreign-plan');
  }
  assert.throws(() => { approved.edits[0].start = 12; }, TypeError);
  assert.throws(() => { approved.edits.push({}); }, TypeError);
  assert.throws(() => { result.findings[0].operation = null; }, TypeError);
  assert.equal(revision.text, text);
});

test('independent operation checker rejects stale policy, invalid ranges, conflicts and altered operations', () => {
  const revision = prose('😀a\u00a0b c\u00a0d \u200b');
  const approved = issue(revision, 0, 1);
  const [first, second] = approved.edits;
  assert.equal(approvedEditsAreValid(revision, approved), true);
  assert.equal(approvedEditsAreValid(revision, { ...approved, catalogueVersion: '0.0.0' }), false);
  assert.equal(approvedEditsAreValid(revision, { ...approved, profile: 'inspect-only' }), false);
  for (const change of [{ start: -1 }, { end: 99 }, { end: 4.5 }, { start: 3.5 }, { start: 1 },
    { start: 0, end: 1 }, { end: 5 }, { ruleId: 'unknown' }, { operation: 'delete' },
    { findingId: 'wrong@3' }, { expectedCodeUnit: 32 }, { replacementCodeUnit: 0 }]) {
    const candidate = { ...approved, edits: [{ ...first, ...change }, second] };
    assert.equal(approvedEditsAreValid(revision, candidate), false);
    failed(apply(revision, candidate), 'foreign-plan');
  }
  for (const edits of [[first, first], [second, first], [{
    ...first, start: 10, end: 11, ruleId: 'zero-width-space', findingId: 'zero-width-space@10',
  }]]) {
    assert.equal(approvedEditsAreValid(revision, { ...approved, edits }), false);
  }
  assert.equal(approvedEditsAreValid(prose(revision.text, {
    protectedSpans: [{ start: 3, end: 4, kind: 'citation' }],
  }), approved), false);
  assert.equal(revision.text, '😀a\u00a0b c\u00a0d \u200b');
});

test('input budget refuses oversized content without scanning or issuing a plan', () => {
  const revision = createRevision('x'.repeat(limits.inputCodeUnits + 1));
  const result = scan(revision);
  assert.equal(result.status, 'input-limit');
  assert.equal(result.scannedCodeUnits, 0);
  assert.equal(result.inputCodeUnits, limits.inputCodeUnits + 1);
  assert.deepEqual(result.findings, []);
  failed(plan(revision, result, []), 'incomplete-scan');
});

test('finding budget distinguishes exact capacity and a truncated prefix', () => {
  const exact = createRevision('\u200b'.repeat(limits.findings) + '🙂');
  assert.equal(scan(exact).status, 'complete');
  const dense = createRevision(exact.text + '\u{e0100}');
  const result = scan(dense);
  assert.equal(result.status, 'finding-limit');
  assert.equal(result.findings.length, limits.findings);
  assert.equal(result.scannedCodeUnits, limits.findings + 2);
  assert.equal(result.scalarCount, limits.findings + 1);
  assert.equal(result.findings.at(-1).start, limits.findings - 1);
  failed(plan(dense, result, []), 'incomplete-scan');
});
