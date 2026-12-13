import assert from 'node:assert/strict';
import { test } from 'node:test';
import { admitHtml } from '../../app/rich-policy/admission.mjs';
import { readWorkerResult, validateWorkerResponse } from '../../app/rich-policy/response.mjs';
import { createSession } from '../../app/rich-policy/session.mjs';
import { paragraphProfile, projectRich } from '../../app/rich-policy/projection.mjs';
import { policyIdentity, styleValue } from '../../app/rich-policy/styles.mjs';
import { transform } from '../../app/rich-policy/transform.mjs';
import { createWholeCleanup } from '../../app/whole-cleanup.mjs';
import { createRichAlignment, unchangedRichDraft, verifyRichOutput } from '../../app/rich-output.mjs';
import { makeCapture } from '../../prototype/phase-2c/session.mjs';

function inspect(plain, html) {
  const session = createSession();
  const admission = admitHtml(html);
  const revision = session.accept(session.replace(makeCapture(plain, html)), admission);
  const align = createRichAlignment();
  const review = createWholeCleanup(session, align);
  return { admission, revision, review, view: review.inspect(revision), alignment: align(revision) };
}

const combined = '<h2>Heading</h2><p>Before a\u00a0b.</p><ul><li>Repeat</li><li>Repeat<ol start="3"><li value="7">• literal <cite>c\u00a0d</cite></li></ol></li></ul><p>After.</p>';
const combinedPlain = 'Heading\r\nBefore a\u00a0b.\r\n\r\nRepeat\r\nRepeat\r\n• literal c\u00a0d\r\nAfter.';

test('R3-R2 margin and border-bottom are bounded by exact value, order and element context', () => {
  for (const [tag, margin] of [['div', '24px 0px 12px'], ['p', '0px 0px 12px'],
    ['h2', '24px 0px 12px'], ['ul', '12px 0px 16px'], ['li', '0px 0px 12px'], ['strong', '0px'], ['em', '0px']]) {
    assert.equal(styleValue(tag,'margin',margin),margin);
  }
  const source = '<div style="border-bottom: 0px rgb(22, 23, 26); margin: 12px 0px 16px">One</div>';
  const { admission, view } = inspect('One',source);
  assert.deepEqual(admission.nodes[0].styles,[['border-bottom','0px rgb(22, 23, 26)'],['margin','12px 0px 16px']]);
  assert.equal(unchangedRichDraft(view).html,source);
  for (const clause of ['margin: -1px','margin: 12%','margin: 0','margin-top: 0px','margin: auto',
    'margin: 0px !important','margin: 0px; margin: 0px','margin: var(--x)','margin: 24px 0 12px',
    'border-bottom: 0px solid rgb(22, 23, 26)','border-bottom: 1px rgb(22, 23, 26)',
    'border-bottom: 0px rgb(22,23,26)','border-bottom: 0px rgb(22, 23, 26) !important',
    'border-bottom: 0px rgb(22, 23, 26); border-bottom-width: 0px']) {
    assert.equal(unchangedRichDraft(inspect('One',`<div style="${clause}">One</div>`).view),null,clause);
  }
  assert.equal(styleValue('a','margin','0px'),null);
  assert.equal(styleValue('p','border-bottom','0px rgb(22, 23, 26)'),null);
});

test('R3-R2 level 4 DIV heading is atomic and protected during authorized cleanup', () => {
  const html = '<div aria-level="4" title="Section" role="heading"><b>a\u00a0b</b></div><p>c\u00a0d</p>';
  const { review, view, alignment, admission } = inspect('a\u00a0b\r\nc\u00a0d', html);
  assert.equal(admission.exportHtml,html);
  assert.deepEqual(admission.nodes[0].attrs,[['aria-level','4'],['title','Section'],['role','heading']]);
  assert.equal(alignment.segments[0].protected,true);
  const changed = transform(review,review.authorizeWhole(view).value).draft;
  assert.equal(changed.html,html.replace('c\u00a0d','c d'));
  assert(verifyRichOutput(changed,alignment,admitHtml(changed.html)));
  for (const source of ['<div role="heading">One</div>','<div aria-level="4">One</div>',
    '<p role="heading" aria-level="4">One</p>','<div role="heading" aria-level="3">One</div>',
    '<div role="heading" aria-level="4" aria-owns="detail">One</div>']) {
    assert(!unchangedRichDraft(inspect('One',source).view));
  }
  assert.equal(admitHtml('<div role="heading" aria-level="4" aria-owns="detail">One</div>').exportWithheld,'unpreserved-provenance');
  const forged = structuredClone(admission);
  forged.nodes[0].attrs.shift();
  assert(!validateWorkerResponse(forged));
  assert(!readWorkerResult({policy:'glyphmendry-professional-css-r1',result:admission}));
  assert.equal(readWorkerResult({policy:policyIdentity,result:admission}),admission);
});

test('R3-R2 exact top-level paragraph gap stays protected across unchanged and changed copies', () => {
  const { review, view, alignment } = inspect(combinedPlain,combined);
  assert.equal(alignment.profile, paragraphProfile);
  const gap = alignment.segments.find(segment => segment.kind === 'paragraph-gap');
  assert.equal(combinedPlain.slice(gap.start,gap.end),'\r\n\r\n');
  assert.equal(gap.path,null);
  assert.equal(gap.protected,true);
  const unchanged = unchangedRichDraft(view);
  const changed = transform(review,review.authorizeWhole(view).value).draft;
  assert.equal(unchanged.plain,combinedPlain);
  assert.equal(unchanged.html,combined);
  assert.equal(changed.plain,combinedPlain.replace('a\u00a0b','a b'));
  assert.equal(changed.html,combined.replace('a\u00a0b','a b'));
  for (const draft of [unchanged,changed]) {
    const receiver = admitHtml(draft.html);
    assert(verifyRichOutput(draft,alignment,receiver));
    assert(!verifyRichOutput(draft,{...alignment,profile:'arbitrary'},receiver));
    assert(!verifyRichOutput(draft,{...alignment,profile:undefined},receiver));
  }
});

test('R3-R2 combined fallback refuses generated, missing or duplicate markers and uncertain whitespace', () => {
  const { admission } = inspect(combinedPlain,combined);
  const negatives = [
    combinedPlain.replace('Repeat','• Repeat'), combinedPlain.replace('Repeat',''),
    combinedPlain.replace('• literal','• • literal'), combinedPlain.replace('• literal','literal'),
    '\r\n'+combinedPlain, combinedPlain+'\r\n',
    combinedPlain.replaceAll('\r\n','\n'), combinedPlain.replace('\r\n','\n'),
    combinedPlain.replace('\r\n\r\n','\r\n\r\n\r\n'),
    combinedPlain.replace('a\u00a0b','a b'),
  ];
  for (const plain of negatives) {
    assert.equal(projectRich(admission.nodes,plain,paragraphProfile).status,'inspection-only');
    assert.equal(unchangedRichDraft(inspect(plain,combined).view),null);
  }
  const legacy=inspect(combinedPlain.replace('\r\n\r\n','\r\n'),combined).alignment;
  assert.equal(legacy.status,'aligned');
  assert.equal(legacy.profile,undefined);
});

test('R3-R2 refusal retains metadata, comment and protected-content policy', () => {
  for (const h of [
    combined.replace('<h2>','<h2 class="framework">'),
    combined.replace('<ul>','<ul data-controller="synthetic">'),
    combined.replace('<ul>','<!-- synthetic framework comment --><ul>'),
    combined.replace('<h2>','<!-- synthetic attribution --><h2>'),
    combined.replace('<ul>','<div></div><ul>'),
    combined.replace('<h2>','<h2 style="white-space: pre">'),
  ]) assert.equal(unchangedRichDraft(inspect(combinedPlain,h).view),null);
});

test('R3-R2 structural path stays bounded and cannot bridge same-node protection', () => {
  const badSeam = inspect('Before\r\n\r\na\u00a0b','<p>Before</p><p>a\u00a0<b>b</b></p>');
  assert.equal(badSeam.alignment.profile,paragraphProfile);
  assert.equal(badSeam.view.eligibleCount,0);
  const within = '<p>Start</p>'.repeat(1500);
  const withinPlain = Array(1500).fill('Start').join('\r\n\r\n');
  assert.equal(inspect(withinPlain,within).alignment.profile,paragraphProfile);
  assert.equal(projectRich([], 'x'.repeat(270145), paragraphProfile).reason, 'projection-limit');
});
