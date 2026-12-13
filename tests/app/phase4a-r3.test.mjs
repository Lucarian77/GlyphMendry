import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRichAlignment, unchangedRichDraft, verifyRichOutput } from '../../app/rich-output.mjs';
import { createWholeCleanup } from '../../app/whole-cleanup.mjs';
import { admitHtml } from '../../prototype/phase-2b/admission.mjs';
import { createSession, makeCapture } from '../../prototype/phase-2c/session.mjs';
import { clipboardFragment } from '../../prototype/phase-2c/alignment.mjs';
import { transform } from '../../prototype/phase-2c/transform.mjs';

function setup(plain, html, response = admitHtml(clipboardFragment(html))) {
  const session = createSession();
  const revision = session.accept(session.replace(makeCapture(plain, html)), response);
  assert(revision);
  const alignmentFor = createRichAlignment();
  const reviewed = createWholeCleanup(session, alignmentFor);
  return { revision, reviewed, view: reviewed.inspect(revision), alignment: alignmentFor(revision) };
}

test('R3 canonical and separator-equivalent declarations yield the same exact model and projection', () => {
  const canonical = '<p style="color: blue; background-color: yellow">Read a\u00a0b.</p>';
  const spaced = '<p style="color\t :blue ;\t background-color : yellow ; ">Read a&nbsp;b.</p>';
  const base = setup('Read a\u00a0b.', canonical);
  const next = setup('Read a\u00a0b.', spaced);
  assert.equal(next.revision.capture.html, spaced);
  assert.equal(next.revision.alignment.reason, 'unverified-source-equivalence');
  assert.equal(next.alignment.sourceEquivalence, 'css-separators');
  assert.deepEqual(next.alignment.segments, base.alignment.segments);
  assert.deepEqual(next.revision.admission.nodes, base.revision.admission.nodes);
  const draft = transform(next.reviewed, next.reviewed.authorizeWhole(next.view).value).draft;
  assert.equal(draft.html, canonical.replace('\u00a0', ' '));
  assert(verifyRichOutput(draft,next.alignment,admitHtml(draft.html)));
});

test('R3 lexical equivalence retains ordered declarations and refuses unrelated attribute or tag repairs', () => {
  const valid = setup('a\u00a0b','<p style="background-color :yellow; color:blue;">a\u00a0b</p>');
  assert.equal(valid.alignment.sourceEquivalence,'css-separators');
  assert.deepEqual(valid.revision.admission.nodes[0].styles,[['background-color','yellow'],['color','blue']]);
  for (const html of [
    '<P style="color:blue;">a\u00a0b</p>', '<p\tstyle="color:blue;">a\u00a0b</p>',
    "<p style='color:blue;'>a\u00a0b</p>", '<p style="Color:blue;">a\u00a0b</p>',
    '<p style="color:blue;" title="x">a\u00a0b</p>', '<p style="color:blue;">a\u00a0b',
    '<p style="color:blue;;">a\u00a0b</p>', '<p style="color: BLUE;">a\u00a0b</p>',
  ]) assert.notEqual(setup('a\u00a0b',html).alignment.status,'aligned',html);
});

test('R3 unsupported CSS or loss, including provenance and non-separator value changes, remain refused', () => {
  for (const value of ['color:red; color:blue;', 'unknown:yes; color:blue;', 'color:/*note*/blue;', 'color:rgb(0,0,255);',
    'font-family: &quot;Quoted&quot;;','color:\\62 lue;', 'color: var(--other);','background-image:url(https://fixture.invalid/)']) {
    const pair=setup('a\u00a0b',`<p style="${value}">a\u00a0b</p>`);
    assert.notEqual(pair.alignment.status,'aligned',value);
    assert.equal(unchangedRichDraft(pair.view),null);
  }
  const provenance=setup('a\u00a0b','<p style="color:blue;">a\u00a0b</p><template><cite>Synthetic attribution</cite></template>');
  assert.equal(provenance.revision.admission.exportWithheld,'unpreserved-provenance');
  assert.equal(unchangedRichDraft(provenance.view),null);
});

test('R3 literal lookalike style text, URL or comment receives no equivalent rewrite', () => {
  for (const html of [
    '<p>style="color:blue;"</p>', '<p title="Look style=\'color:blue;\'">Text</p>',
    '<p style="color:blue;">Text</p><!-- style="color:blue;" -->',
  ]) {
    const plain=html.includes('>style=')?'style="color:blue;"':'Text';
    assert.notEqual(setup(plain,html).alignment.status,'aligned');
  }
  const valid=setup('Text','<p title="Look style=&quot;color:blue;&quot;" style="color:blue;">Text</p>');
  assert.equal(valid.alignment.sourceEquivalence,'css-separators');
  assert.equal(unchangedRichDraft(valid.view).html,'<p title="Look style=&quot;color:blue;&quot;" style="color: blue">Text</p>');
});

test('R3 unchanged proof preserves zero/no-eligible found states without an edit capability', () => {
  for(const word of ['Notes','a\u00a0b']) {
    const markup=`<p><cite>${word}</cite></p>`;
    const {reviewed,view,alignment}=setup(word,markup);
    assert.equal(view.eligibleCount,0);
    assert(!reviewed.authorizeWhole(view).ok);
    const draft=unchangedRichDraft(view);
    assert(Object.isFrozen(draft));
    assert.equal(draft.plain,word);assert.equal(draft.html,markup);
    assert(verifyRichOutput(draft,alignment,admitHtml(markup)));
    assert(!verifyRichOutput(draft,alignment,admitHtml(`<p><strong>${word}</strong></p>`)));
    assert(!verifyRichOutput(draft,alignment,null));
    assert(!verifyRichOutput(draft,{...alignment,segments:[]},admitHtml(markup)));
  }
});

test('R3 missing, incomplete, mismatched and lossy rich states withhold unchanged proof', () => {
  const dense='a\u00a0b '.repeat(10001)+'last';
  for (const [plain,html] of [[null,'<p>Notes</p>'],['a',''],['a','<p>b</p>'],[dense,`<p>${dense}</p>`],
    ['a','<p data-example="source">a</p>'],['a','<p>a</p><!-- attribution -->']]) {
    const pair=setup(plain,html);
    assert.equal(unchangedRichDraft(pair.view),null);
  }
});

test('R3 strict nested list projection preserves signed numbering, literal bullet, and protected citation', () => {
  const plain='Heading\r\nParent a\u00a0b\r\nRepeat c\u00a0d\r\nRepeat c\u00a0d\r\n• literal source a\u00a0b\r\nAfter.';
  const html='<h2>Heading</h2><ul><li>Parent <strong>a\u00a0b</strong><ol start="-999"><li>Repeat c\u00a0d</li><li value="999">Repeat c\u00a0d</li></ol></li><li>• literal <cite>source a\u00a0b</cite></li></ul><p>After.</p>';
  const {reviewed,view,alignment}=setup(plain,html);
  assert.equal(view.eligibleCount,3);
  const draft=transform(reviewed,reviewed.authorizeWhole(view).value).draft;
  assert.equal(draft.html,html.replace('\u00a0',' ').replaceAll('Repeat c\u00a0d','Repeat c d'));
  assert.equal(draft.plain,plain.replace('\u00a0',' ').replaceAll('Repeat c\u00a0d','Repeat c d'));
  assert(verifyRichOutput(draft,alignment,admitHtml(draft.html)));
  assert(alignment.segments.filter(s=>s.kind==='block').every(s=>s.protected && s.path===null));
});

test('R3 ambiguous generated, missing and duplicate markers, list whitespace and structure remain refused', () => {
  const html='<ol start="3"><li>Repeat</li><li>Repeat</li></ol>';
  for(const plain of ['3. Repeat\r\n4. Repeat','3. Repeat\r\nRepeat','3. 3. Repeat\r\n4. Repeat','Repeat\r\n  Repeat','Repeat\r\n\r\nRepeat']) {
    assert.equal(unchangedRichDraft(setup(plain,html).view),null);
  }
  for(const invalid of ['<ul>repeat</ul>','<li>repeat</li>','<ol><p>repeat</p></ol>','<ol start="1000"><li>repeat</li></ol>',
    '<ul class="browser-list"><li>repeat</li></ul>','<ul style="list-style-type: square"><li>repeat</li></ul>']) {
    assert.equal(unchangedRichDraft(setup('repeat',invalid).view),null);
  }
});

test('R3 marker-free list split-node, link protection, and bounded long structure', () => {
  const paired=setup('a\u00a0b\r\nc\u00a0d','<ul><li>a\u00a0<b>b</b></li><li><a href="https://fixture.invalid/">c\u00a0d</a></li></ul>');
  assert.equal(paired.view.eligibleCount,0);
  assert(unchangedRichDraft(paired.view));
  const count=1500;
  const valid=setup(Array(count).fill('Item').join('\r\n'),'<ul>'+'<li>Item</li>'.repeat(count)+'</ul>');
  assert(unchangedRichDraft(valid.view));
  const exceeded=setup(Array(4001).fill('Item').join('\n'),'<ul>'+'<li>Item</li>'.repeat(4001)+'</ul>');
  assert.equal(unchangedRichDraft(exceeded.view),null);
});
