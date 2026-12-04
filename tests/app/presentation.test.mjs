import assert from 'node:assert/strict';
import { test } from 'node:test';
import { character, codePoint, excerpt, findingDecision, matchingIndices, pageRange } from '../../app/presentation.mjs';
import { mountTheme, themeChoice } from '../../app/theme.mjs';
import { createRevision, scan } from '../../src/core/unicode/index.ts';

function findings(text, options = {}) {
  const result = scan(createRevision(text, options));
  return result.findings.map(finding => ({ finding, selectable: finding.review === 'eligible' && result.status === 'complete' }));
}

test('APP-P01 presentation truncation preserves the exact UTF-16 boundary', () => {
  const value = 'a'.repeat(4095) + '\u{1f600}';
  const view = excerpt(value);
  assert.equal(view.end, 4095);
  assert.equal(view.readable, value.slice(0, view.end));
  assert.equal(JSON.parse(view.diagnostic), value.slice(0, view.end));
});

test('APP-P02 escaped plain view explicitly represents bidi controls and isolated UTF-16', () => {
  const input = '<b>\u202e \ud800 a\u200db\r\n\0';
  const view = excerpt(input);
  assert.equal(view.readable, '<b>[\\u202e] [\\ud800] a[\\u200d]b\r\n[\\u0000]');
  assert.equal(JSON.parse(view.diagnostic), input);
  assert.equal(codePoint(0xe0100), 'U+E0100');
});

test('APP-P03 point, name, catalogue category and Unicode category search find exact indices', () => {
  const rows = findings('a\u00a0b \u200dc \u{e0100}');
  assert.equal(matchingIndices(rows, ' ', 'all'), null);
  for (const query of ['u+00a0', '00A0', '0x00a0', 'no-break space', 'Spacing', 'Zs']) {
    assert.deepEqual(matchingIndices(rows, query, 'all'), [0]);
  }
  assert.deepEqual(matchingIndices(rows, 'E0100', 'all'), [2]);
  assert.deepEqual(matchingIndices(rows, 'shaping', 'protected'), [1]);
  assert.deepEqual(matchingIndices(rows, '[.*?+', 'all'), []);
  assert.deepEqual(matchingIndices(rows, 'x'.repeat(80)+'u+00a0', 'all'), []);
});

test('APP-P04 filters preserve the original ordering and inspect-only semantics', () => {
  const rows = findings('a\u00a0b c\u00a0d \u200d', {
    profile:'prose', eligibleProse:[{ start:0, end:3 }],
  });
  assert.deepEqual(matchingIndices(rows, '', 'eligible'), [0]);
  assert.deepEqual(matchingIndices(rows, '', 'protected'), [2]);
  assert.deepEqual(matchingIndices(rows, '', 'inspection'), [1]);
  assert.match(findingDecision(rows[0], 'complete'), /U\+0020 SPACE/);
  assert.match(findingDecision(rows[1], 'complete'), /attested prose/);
  assert.match(findingDecision(rows[2], 'complete'), /legitimate purpose/);
  assert.deepEqual(rows.map(row => row.finding.start), [1, 5, 8]);
});

test('APP-P05 explanations report catalogue rationale and label isolated UTF-16', () => {
  const rows = findings('\u200d\ud800');
  const first = character(rows[0].finding);
  assert.equal(first.name, 'ZERO WIDTH JOINER');
  assert.equal(first.category, 'shaping');
  assert(first.reason.length > 10);
  const second = character(rows[1].finding);
  assert.equal(second.name, 'Isolated UTF-16 code unit');
  assert.equal(second.category, 'malformed-utf16');
});

test('APP-P06 pages are bounded for empty, last and invalid requests', () => {
  assert.deepEqual(pageRange(0, 4), { page:1, pages:1, start:0, end:0 });
  assert.deepEqual(pageRange(51, 2), { page:2, pages:2, start:50, end:51 });
  assert.deepEqual(pageRange(10000, 200), { page:200, pages:200, start:9950, end:10000 });
  assert.deepEqual(pageRange(10000, 99999), pageRange(10000, 200));
  assert.deepEqual(pageRange(30, NaN), pageRange(30, 1));
});

test('APP-P07 theme accepts exactly three enum values and mounts to session default', () => {
  const control = new EventTarget();
  const root = { dataset: {} };
  control.value = 'dark';
  mountTheme(control, root);
  assert.equal(root.dataset.theme, 'system');
  for (const theme of ['light','dark','system']) {
    control.value = theme;
    control.dispatchEvent(new Event('change'));
    assert.equal(root.dataset.theme, themeChoice(theme));
  }
  for (const invalid of ['Dark', 'dark light', '__proto__', '', null, 42]) {
    control.value = invalid;
    control.dispatchEvent(new Event('change'));
    assert.equal(root.dataset.theme, 'system');
    assert.equal(control.value, 'system');
  }
});
