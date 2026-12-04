import assert from 'node:assert/strict';
import test from 'node:test';
import { admitHtml } from '../../prototype/phase-2b/admission.mjs';
import { align, alignmentLimits, clipboardFragment, project, scalarBoundary } from '../../prototype/phase-2c/alignment.mjs';
import { captureLimit, createSession, flavorState, makeCapture } from '../../prototype/phase-2c/session.mjs';

const mapping = (plain, html) => align(makeCapture(plain, html), admitHtml(clipboardFragment(html)));

test('clipboard flavors preserve case, raw UTF-16, CRLF, empty and absent independently', () => {
  const raw = makeCapture('A\r\n\ud800', null);
  assert.equal(raw.plain, 'A\r\n\ud800');
  assert.equal(flavorState(raw.plain), 'malformed');
  assert.equal(flavorState(raw.html), 'absent');
  assert.equal(flavorState(''), 'empty');
  assert.equal(flavorState('a'), 'present');
  assert(Object.isFrozen(raw));
  assert(makeCapture('x'.repeat(captureLimit), null));
  assert.equal(makeCapture('x'.repeat(captureLimit), 'x'), null);
});

test('same-text replacement invalidates worker results; admitted data is owned and deeply frozen', () => {
  const session = createSession();
  const input = { plain: 'a\u00a0b', html: '<p>a\u00a0b</p>' };
  const first = session.replace(input);
  const second = session.replace(input);
  input.plain = 'mutated';
  assert.notEqual(first.id, second.id);
  const reply = admitHtml(second.capture.html);
  assert.equal(session.accept(first, reply), null);
  assert.equal(session.accept(second, null), null);
  const admitted = session.accept(second, reply);
  assert.equal(admitted.capture.plain, 'a\u00a0b');
  assert.equal(admitted.alignment.status, 'aligned');
  reply.nodes[0].children[0].text = 'mutated';
  assert.equal(admitted.admission.nodes[0].children[0].text, 'a\u00a0b');
  assert(Object.isFrozen(admitted.admission.nodes[0].children[0]));
  const restored = session.restore();
  assert.notEqual(admitted.id, restored.id);
  assert.equal(restored.capture.html, first.capture.html);
  session.reset();
  assert.equal(session.current(), null);
  assert.equal(session.accept(restored, reply), null);
});

test('maps repeated strings, nested formatting and supplementary characters by exact path', () => {
  const text = '😀a\u00a0ba\u00a0b';
  const html = '<p>😀<strong>a&nbsp;b</strong><i>a&#160;b</i></p>';
  const result = mapping(text, html);
  assert.deepEqual(result, mapping(text, html));
  assert.deepEqual(result.segments.map(({ path, start, end }) => [path, start, end]),
    [[[0, 0], 0, 2], [[0, 1, 0], 2, 5], [[0, 2, 0], 5, 8]]);
  assert.equal(scalarBoundary(text, 1), false);
});

test('recognizes exactly the known clipboard wrappers and keeps raw flavors immutable', () => {
  const html = '<html>\r\n<body>\r\n<!--StartFragment--><html><head></head><body><p>a&nbsp;b</p></body></html><!--EndFragment-->\r\n</body>\r\n</html>';
  const capture = makeCapture('a\u00a0b', html);
  assert.equal(align(capture, admitHtml(clipboardFragment(html))).clipboardWrapperRemoved, true);
  assert.equal(capture.html, html);
  assert.equal(mapping('a\u00a0b', '<body data-provenance="marker"><p>a&nbsp;b</p></body>').status, 'inspection-only');
});

test('distinguishes block, br, table-cell, list and CRLF structural offsets', () => {
  const html = '<h2>Head</h2><p>one<br>two</p><ul><li>red</li><li>blue</li></ul>' +
    '<table><tbody><tr><td>A</td><td>B</td></tr><tr><td>C</td></tr></tbody></table>';
  const plain = 'Head\r\none\ntwo\nred\nblue\nA\tB\nC';
  const result = mapping(plain, html);
  assert.equal(result.status, 'aligned');
  const generated = result.segments.filter(part => part.path === null);
  assert.deepEqual(generated.map(part => [part.kind, plain.slice(part.start, part.end)]), [
    ['block', '\r\n'], ['line-break', '\n'], ['block', '\n'], ['block', '\n'],
    ['block', '\n'], ['table-cell', '\t'], ['block', '\n'],
  ]);
  assert(generated.every(part => part.protected));
  assert.equal(mapping('• red', '<ul><li>red</li></ul>').status, 'inspection-only');
});

test('preformatted text is mapped literally and protected from reviewed prose edits', () => {
  const result = mapping(' x\t\ny\u00a0z', '<pre> x\t\ny\u00a0z</pre>');
  assert.equal(result.status, 'aligned');
  assert(result.segments[0].protected);
  assert.equal(mapping(' x\t\r\ny\u00a0z', '<pre> x\t\ny\u00a0z</pre>').status, 'inspection-only');
});

test('inline transitions between whitespace modes refuse ambiguous boundary spaces', () => {
  const result = mapping('a  b', '<p>a <span style="white-space: pre-wrap"> b</span></p>');
  assert.equal(result.reason, 'mixed-whitespace-boundary');
});

test('inspects but refuses rich editing for structural repairs, whitespace loss, unsupported markup and provenance loss', () => {
  for (const [plain, html] of [
    ['  a', '<p>  a</p>'], ['a  b', '<p>a <b> b</b></p>'], ['a ', '<p>a </p>'],
    ['a b', '<p>a&nbsp;b</p>'], ['a', '<p>a'], ['a', '<div id="layout">a</div>'],
    ['a', '<meta name="AUTHOR" content="Synthetic author"><p>a</p>'], ['a', '<p style="white-space: pre-line">a</p>'],
    ['a', '<p title=x TITLE=y>a</p>'], ['\ud800', '<p>a</p>'], [null, '<p>a</p>'],
  ]) assert.equal(mapping(plain, html).status, 'inspection-only', html);
});

test('projected text limit is exact with no partial mapping on overflow', () => {
  const largest = 'x'.repeat(alignmentLimits.units);
  assert.equal(project([{ text: largest }], largest).status, 'aligned');
  const over = largest + 'x';
  assert.deepEqual(project([{ text: over }], over), { status: 'inspection-only', reason: 'projection-limit' });
});
