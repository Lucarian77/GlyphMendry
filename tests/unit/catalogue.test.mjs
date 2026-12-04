import assert from 'node:assert/strict';
import test from 'node:test';
import { apply, catalogue, catalogueVersion, createRevision, plan, scan, unicodeVersion } from '../../src/core/unicode/index.ts';
import { golden, multilingual, referenceInventory } from '../fixtures/golden.mjs';

test('catalogue versions, immutable definitions and golden fixture coverage', () => {
  assert.equal(unicodeVersion, '18.0.0');
  assert.equal(catalogueVersion, '1.0.0');
  assert.deepEqual(new Set(catalogue.map(({ id }) => id)), new Set(golden.map(([id]) => id)));
  assert.deepEqual(catalogue.filter(({ operation }) => operation !== null).map(({ id }) => id), ['no-break-space']);
  assert.throws(() => { catalogue[0].ranges[0][0] = 1; }, TypeError);
  assert.throws(() => { catalogue[0].sources.push('invalid'); }, TypeError);
});

for (const [id, value, officialName, generalCategory, review, alias = null] of golden) {
  test(`golden rule ${id}`, () => {
    const character = String.fromCodePoint(value);
    const snapshot = createRevision(`A😀${character}B`);
    const result = scan(snapshot);
    assert.equal(result.status, 'complete');
    assert.deepEqual(result.findings, [{
      id: `${id}@3`, ruleId: id,
      kind: id === 'isolated-surrogate' ? 'isolated-code-unit' : 'scalar',
      value, officialName, nameAlias: alias, generalCategory, start: 3, end: 3 + character.length,
      line: 1, columnUtf16: 4, review, operation: null,
    }]);
    assert.deepEqual(plan(snapshot, result, [result.findings[0].id]), { ok: false, reason: 'ineligible-finding' });
  });
}

test('all 20 reference values are inventoried and preserved by default', () => {
  const revision = createRevision(referenceInventory.map(([value]) => String.fromCodePoint(value)).join(''));
  const result = scan(revision);
  assert.deepEqual(result.findings.map(({ value, ruleId }) => [value, ruleId]), referenceInventory);
  assert.equal(result.findings.every(({ operation }) => operation === null), true);
  assert.equal(apply(revision, plan(revision, result, []).value).value.revision.text, revision.text);
});

test('controls with no UCD name or control alias are reported without a fabricated name', () => {
  const [finding] = scan(createRevision('\u0080')).findings;
  assert.equal(finding.officialName, null);
  assert.equal(finding.nameAlias, null);
  assert.equal(finding.generalCategory, 'Cc');
});

for (const [name, text] of multilingual) {
  test(`preserves every code unit for ${name}`, () => {
    const revision = createRevision(text);
    const result = scan(revision);
    const applied = apply(revision, plan(revision, result, []).value);
    assert.equal(result.status, 'complete');
    assert.equal(result.scannedCodeUnits, text.length);
    assert.equal(applied.value.revision.text, text);
    assert.deepEqual(applied.value.remaining, result);
  });
}
