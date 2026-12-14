import assert from 'node:assert/strict';
import { test } from 'node:test';
import { character, codePoint, excerpt, findingDecision, matchingIndices, pageRange, previewChanges, visualizeText } from '../../app/presentation.mjs';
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

test('APP-P08 diagnostic markers distinguish spaces, tabs and exact newline boundaries', () => {
  assert.equal(visualizeText('a b\u00a0c\t\r\nX\nY\rZ\u200b\u202e\ud800'),
    'a·b[NBSP]c[TAB][CRLF]\nX[LF]\nY[CR]\nZ[ZERO WIDTH SPACE U+200B][RIGHT-TO-LEFT OVERRIDE U+202E][U+D800]');
});

test('APP-P09 diagnostic rendering keeps an emoji cluster together and never clips it mid-sequence', () => {
  const family = '👩\u200d👩\u200d👦';
  assert.equal(visualizeText(family), family + '[ZERO WIDTH JOINER U+200D]'.repeat(2));
  assert.equal(excerpt('x'.repeat(4094) + family).end, 4094);
  assert.equal(excerpt('x'.repeat(4095) + '\r\n').end, 4095);
  assert.equal(visualizeText('x\u200dy'), 'x[ZERO WIDTH JOINER U+200D]y');
});

test('APP-P10 paired change marks retain exact offsets within both preview limits', () => {
  const edits = Array.from({ length: 130 }, (_, index) => ({ start: index * 3 + 1, end: index * 3 + 2 }));
  assert.deepEqual(previewChanges(edits, 4), { visible: [edits[0]], limited: false });
  assert.deepEqual(previewChanges(edits, 390), { visible: edits.slice(0, 128), limited: true });
});

test('APP-P11 every approved spacing and filler scalar uses its pinned diagnostic name', () => {
  const named = [
    [0x115f, 'HANGUL CHOSEONG FILLER'], [0x1160, 'HANGUL JUNGSEONG FILLER'], [0x1680, 'OGHAM SPACE MARK'],
    [0x2000, 'EN QUAD'], [0x2001, 'EM QUAD'], [0x2002, 'EN SPACE'], [0x2003, 'EM SPACE'],
    [0x2004, 'THREE-PER-EM SPACE'], [0x2005, 'FOUR-PER-EM SPACE'], [0x2006, 'SIX-PER-EM SPACE'],
    [0x2007, 'FIGURE SPACE'], [0x2008, 'PUNCTUATION SPACE'], [0x2009, 'THIN SPACE'], [0x200a, 'HAIR SPACE'],
    [0x202f, 'NARROW NO-BREAK SPACE'], [0x205f, 'MEDIUM MATHEMATICAL SPACE'],
    [0x2800, 'BRAILLE PATTERN BLANK'], [0x3000, 'IDEOGRAPHIC SPACE'],
    [0x3164, 'HANGUL FILLER'], [0xffa0, 'HALFWIDTH HANGUL FILLER'],
  ];
  for (const [value, name] of named) {
    const text = String.fromCodePoint(value);
    const expected = `[${name} ${codePoint(value)}]`;
    assert.equal(visualizeText(text), expected);
    assert.equal(visualizeText('a' + text + 'b'), 'a' + expected + 'b');
  }
  assert.equal(visualizeText('\u00a0'), '[NBSP]');
  assert.equal(visualizeText('a\u200bb\ufeff'), 'a[ZERO WIDTH SPACE U+200B]b[ZERO WIDTH NO-BREAK SPACE U+FEFF]');
  assert.equal(visualizeText('\ufeffa'), '[ZERO WIDTH NO-BREAK SPACE U+FEFF]a');
  assert.equal(visualizeText('a\u180e\u2028'), 'a[U+180E][U+2028]');
});

test('APP-P12 contextual annotations preserve qualified Jamo, Hangul and Braille sequences', () => {
  for (const [run, marker] of [
    ['\u115f\u1161\u11a8', '[HANGUL CHOSEONG FILLER U+115F]'],
    ['\u1100\u1160\u11a8', '[HANGUL JUNGSEONG FILLER U+1160]'],
    ['\u3131\u3164\u314f', '[HANGUL FILLER U+3164]'],
    ['\uffa1\uffa0\uffc2', '[HALFWIDTH HANGUL FILLER U+FFA0]'],
    ['\u2801\u2800\u281b', '[BRAILLE PATTERN BLANK U+2800]'],
  ]) {
    assert.equal(visualizeText(run), run + marker);
  }
  assert.equal(visualizeText('a\u115f\u1160'), 'a[HANGUL CHOSEONG FILLER U+115F][HANGUL JUNGSEONG FILLER U+1160]');
});

test('APP-P13 safe script joiners and variation selectors keep their exact sequence without raw directional controls', () => {
  const zwj = '[ZERO WIDTH JOINER U+200D]';
  const zwnj = '[ZERO WIDTH NON-JOINER U+200C]';
  const rlo = '[RIGHT-TO-LEFT OVERRIDE U+202E]';
  for (const [run, marker] of [
    ['\u0644\u200d\u0627', zwj], ['\u0644\u200c\u0627', zwnj],
    ['\u0915\u094d\u200d\u0937', zwj], ['\u0995\u09cd\u200c\u09b7', zwnj],
  ]) {
    assert.equal(visualizeText(run + '\u202e'), run + marker + rlo);
  }
  assert.equal(visualizeText('\u0644\u200d!'), '\u0644' + zwj + '!');
  assert.equal(visualizeText('a\u200c\u0627'), 'a' + zwnj + '\u0627');
  assert.equal(visualizeText('1\ufe0f\u20e3'), '1\ufe0f\u20e3[VARIATION SELECTOR U+FE0F]');
  assert.equal(visualizeText('\u4e00\u{e0100}'), '\u4e00\u{e0100}[VARIATION SELECTOR U+E0100]');
  assert.equal(visualizeText('a\u034f\u0301'), 'a\u034f\u0301[COMBINING GRAPHEME JOINER U+034F]');
});

test('APP-P14 marker expansion stays within a single bounded excerpt and reports isolated units', () => {
  const repeated = '\u202f'.repeat(4096) + '\u3000';
  const { end } = excerpt(repeated);
  assert.equal(end, 4096);
  assert.equal(visualizeText(repeated.slice(0, end)), '[NARROW NO-BREAK SPACE U+202F]'.repeat(4096));
  assert.equal(visualizeText('\ud800\r\n\udc00\u{1f600}'), '[U+D800][CRLF]\n[U+DC00]😀');
  const jamo = '\u1100\u1160\u11a8';
  assert.equal(excerpt('x'.repeat(4094) + jamo).end, 4094);
});
