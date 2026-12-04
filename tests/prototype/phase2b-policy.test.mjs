import assert from 'node:assert/strict';
import test from 'node:test';
import { admitHtml } from '../../prototype/phase-2b/admission.mjs';
import { limits, safeDestination, styleValues } from '../../prototype/phase-2b/policy.mjs';

const admitted = source => {
  const result = admitHtml(source);
  assert.equal(result.status, 'admitted', result.reason);
  return result;
};

test('keeps admitted headings, headings metadata, inline emphasis, paragraphs and breaks', () => {
  const html = '<h2 lang="fr" dir="auto" title="A heading">A <em>café</em></h2><p><b>B</b><strong>S</strong><i>I</i><mark>M</mark><u>U</u><s>S</s><sub>2</sub><sup>3</sup><br>line</p>';
  const result = admitted(html);
  assert.equal(result.exportHtml, html);
  assert.deepEqual(Object.keys(result.issues), []);
});

test('keeps nested lists, numbering, table structure, bounded spans, and preformatted text', () => {
  const html = '<ol start="03"><li value="5">Outer<ul><li>Inner</li></ul></li></ol><table><caption>Evidence</caption><colgroup><col span="2"></colgroup><thead><tr><th scope="col" colspan="2">H</th></tr></thead><tbody><tr><td rowspan="2">A</td><td>B</td></tr><tr><td>C</td></tr></tbody></table><pre>\n\n  one &amp; &lt;x&gt;</pre>';
  const result = admitted(html);
  assert.equal(result.exportHtml, html.replace('start="03"', 'start="3"'));
});

test('typed CSS keeps reviewed properties and canonicalizes bounded values', () => {
  const losses = [];
  assert.deepEqual(styleValues("font-family:'Georgia', serif; font-size:22.00px; color:#AbC; background-color: RGBA(2, 3, 4, .5); font-weight:700; font-style:italic;text-decoration:line-through underline; text-align:center; vertical-align:super; white-space:pre-wrap;", issue => losses.push(issue)), [
    ['font-family', '"Georgia", serif'], ['font-size', '22px'], ['color', '#abc'], ['background-color', 'rgba(2, 3, 4, 0.5)'], ['font-weight', '700'],
    ['font-style', 'italic'], ['text-decoration-line', 'underline line-through'], ['text-align', 'center'], ['vertical-align', 'super'], ['white-space', 'pre-wrap'],
  ]);
  assert.deepEqual(losses, []);
});

test('typed CSS rejects fetch-capable, escaped, duplicate, ambiguous and out-of-range clauses', () => {
  const bad = ['background:url(https://fixture.invalid/x)', 'color:var(--x)', 'color:rgb(999,0,0)',
    'color: red !important', 'font-family:url(https://fixture.invalid/x)', 'font-family:"Georgia; red"',
    'font-size:999px', 'font-size:calc(1px)', 'text-align:inherit', 'color:r\\65 d', '@import "x"',
    'display:none', '--x:red', 'color:\u0000red', 'text-decoration-line:bad'];
  for (const declaration of bad) {
    const loss = [];
    assert.deepEqual(styleValues(declaration, code => loss.push(code)), [], declaration);
    assert.ok(loss.length, declaration);
  }
  const loss = [];
  assert.deepEqual(styleValues('color:red; COLOR:blue', entry => loss.push(entry)), [['color', 'red']]);
  assert.deepEqual(loss, ['style-declaration']);
});

test('absolute HTTP and HTTPS export destinations can retain safe query and anchor text', () => {
  assert.equal(safeDestination('https://EXAMPLE.invalid:443/path?q=a&n=b#cite'), 'https://example.invalid/path?q=a&n=b#cite');
  assert.equal(safeDestination('http://example.invalid/'), 'http://example.invalid/');
  const html = '<blockquote cite="https://example.invalid/quote">Source <a data-citation="paper" href="https://example.invalid/?a=1&amp;b=2">[1]</a></blockquote>';
  assert.equal(admitted(html).exportHtml, html);
});

test('rejects ambiguous relative, obfuscated, local-file and credentialed destinations', () => {
  for (const url of ['javascript:alert(1)', '\tHTTPS://example.invalid', 'https://user:pass@example.invalid',
    'https://example.invalid/%2f', 'https://example.invalid/Some text', 'https://example.invalid/\\path',
    'https:\\/\\/example.invalid', '//example.invalid', '../local', '#note', 'file:///local', 'data:text/html,x',
    'https://0x7f000001', 'https://example.invalid:99999', 'https:///example.invalid', 'https://exa\nmple.invalid']) {
    assert.equal(safeDestination(url), null, url);
  }
  assert.equal(admitted('<a href="java&#x73;cript:No">Text</a>').exportHtml, '<a>Text</a>');
});

test('keeps known citation and provenance fields and visible disclosure text', () => {
  const html = '<p data-provenance="synthetic origin" data-disclosure="visible"><strong>Disclosure</strong> note</p><a href="https://example.invalid/paper" role="doc-noteref" data-attribution="example">See [1]</a>';
  const result = admitted(html);
  assert.equal(result.exportHtml, html);
  assert.equal(result.exportWithheld, null);
});

test('withholds affected rich output when known provenance cannot be represented', () => {
  for (const html of [
    '<a data-citation="sample" href="#fn1">[1]</a>',
    '<meta name="author" content="synthetic"><p>Visible disclosure</p>',
    '<span data-other-provenance="synthetic">Visible disclosure</span>',
    '<template><p data-provenance="synthetic">hidden</p></template><p>Visible disclosure</p>',
    '<!-- provenance marker --><p>Visible disclosure</p>',
    '<p id="fn1" data-citation="book">Visible source</p>',
  ]) {
    const result = admitted(html);
    assert.equal(result.exportHtml, null, html);
    assert.equal(result.exportWithheld, 'unpreserved-provenance', html);
    assert(result.nodes.length, html);
  }
});

test('drops active, resource, foreign and clobbering features while preserving supported harmless text', () => {
  const html = '<!--StartFragment--><p id="preview" name="body" onclick="marker()">Visible</p>' +
    '<img src="file:///synthetic" srcset="https://fixture.invalid/a"><object data="https://fixture.invalid/o">drop</object>' +
    '<iframe srcdoc="x"></iframe><script>drop</script><style>@import "x";</style><base href="https://fixture.invalid/">' +
    '<meta http-equiv="refresh" content="0;url=https://fixture.invalid/"><form action="https://fixture.invalid/"><button formaction="x">Label</button></form>' +
    '<svg><text>foreign</text></svg><math><mi>x</mi></math><span background="x">Tail</span><p>&lt;img src=x&gt;</p><!--EndFragment-->';
  const result = admitted(html);
  assert.equal(result.exportHtml, '<p>Visible</p>Label<span>Tail</span><p>&lt;img src=x&gt;</p>');
  assert.ok(result.issues['discarded-subtree'] >= 7);
  assert.ok(result.issues['unwrapped-element'] >= 3);
  assert.ok(result.issues.attribute >= 3);
  assert.ok(result.issues['url-attribute'] >= 1);
  assert.ok(result.discardedTextUnits >= 11);
});

test('Office-like wrappers unwrap safely and distinguish presentation loss from text', () => {
  const result = admitted('<div class="WordSection1"><p class="MsoNormal" style="mso-margin-top-alt:auto;color:blue"><b>Disclosure</b> Text</p></div>\r\n');
  assert.equal(result.exportHtml, '<div><p style="color: blue"><b>Disclosure</b> Text</p></div>\n');
  assert.equal(result.issues['style-declaration'], 1);
  assert.equal(result.issues.attribute, 2);
  assert.equal(result.issues['html-line-ending-normalization'], 1);
  assert.equal(result.discardedTextUnits, 0);
});

test('normalizes malformed nesting and rejects ambiguous duplicates before admission', () => {
  const nested = admitted('<b><i>text</b>tail</i><table><tr><td>A</table>');
  assert.match(nested.exportHtml, /<b><i>text<\/i><\/b><i>tail<\/i>/);
  assert.match(nested.exportHtml, /<tbody><tr><td>A<\/td><\/tr><\/tbody>/);
  assert.deepEqual(admitHtml('<a HREF="https://example.invalid" href="data:x">Text</a>'),
    { status: 'refused', reason: 'ambiguous-duplicate-attribute' });
});

test('keeps hostile-looking escaped text and reparse preserves admitted structure', () => {
  const original = '<pre>\n\n  &lt;img src=x onerror=y&gt; &amp; &quot;tag&quot;</pre><p>One<foo>Two</foo>Three</p>';
  const first = admitted(original);
  const second = admitted(first.exportHtml);
  assert.deepEqual(first.nodes, second.nodes);
  assert.equal(first.exportHtml, second.exportHtml);
  assert.equal(first.nodes[0].children[0].text, '\n  <img src=x onerror=y> & "tag"');
});

test('rejects invalid input and malformed UTF-16 without repair', () => {
  assert.deepEqual(admitHtml({ text: 'invalid' }), { status: 'refused', reason: 'invalid-input' });
  assert.deepEqual(admitHtml('<p>\ud800</p>'), { status: 'refused', reason: 'malformed-utf16' });
  assert.equal(admitted('<p>𐐀😀</p>').exportHtml, '<p>𐐀😀</p>');
});

test('pre-parse cap is byte-based and distinguishes an exact-size harmless wrapper', () => {
  const comment = '<!--' + 'é'.repeat((limits.htmlBytes - 8) / 2) + '-->x';
  assert.equal(Buffer.byteLength(comment), limits.htmlBytes);
  assert.equal(admitted(comment).exportHtml, 'x');
  assert.equal(admitHtml(comment + 'é').reason, 'html-byte-limit');
  assert.equal(admitHtml('x'.repeat(limits.htmlBytes + 1)).reason, 'html-byte-limit');
});

test('applies finite independent depth, node, work, attribute and text budgets', () => {
  const attrs = count => Array.from({ length: count }, (_, n) => `x${n}=a`).join(' ');
  const scenarios = [
    ['depth-limit', '<div>'.repeat(55) + 'x' + '</div>'.repeat(55)],
    ['node-limit', '<br>'.repeat(limits.nodes + 1)],
    ['parser-work-limit', '<div></div>'.repeat(3800)],
    ['attribute-count-limit', `<p ${attrs(25)}>x</p>`],
    ['attribute-count-limit', `<p ${attrs(20)}></p>`.repeat(650)],
    ['attribute-length-limit', `<p title="${'x'.repeat(limits.attributeUnits + 1)}">x</p>`],
    ['text-limit', 'x'.repeat(limits.textUnits + 1)],
    ['parse-error-limit', '<p x="1"y="2"></p>'.repeat(limits.parseErrors + 1)],
  ];
  for (const [reason, html] of scenarios) assert.deepEqual(admitHtml(html), { status: 'refused', reason });
  assert.equal(admitted('<p title="' + 'x'.repeat(limits.attributeUnits) + '">x</p>').issues.attribute, undefined);
  assert.equal(admitted('<div>'.repeat(12) + 'x' + '</div>'.repeat(12)).issues['unwrapped-element'], undefined);
});

test('serializing repetitive escapable attributes stops at the output budget', () => {
  const html = `<p title="${'&'.repeat(limits.attributeUnits)}">x</p>`.repeat(250);
  assert.deepEqual(admitHtml(html), { status: 'refused', reason: 'output-limit' });
});
