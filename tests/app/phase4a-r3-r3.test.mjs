import assert from 'node:assert/strict';
import { test } from 'node:test';
import { admitHtml } from '../../app/rich-policy/admission.mjs';
import { flatListCrlfProfile, flatListProfile, paragraphProfile, projectRich } from '../../app/rich-policy/projection.mjs';
import { createSession } from '../../app/rich-policy/session.mjs';
import { transform } from '../../app/rich-policy/transform.mjs';
import { createRichAlignment, unchangedRichDraft, verifyRichOutput } from '../../app/rich-output.mjs';
import { createWholeCleanup } from '../../app/whole-cleanup.mjs';
import { alignmentLimits } from '../../prototype/phase-2c/alignment.mjs';
import { mappedContext } from '../../prototype/phase-2c/review.mjs';
import { makeCapture } from '../../prototype/phase-2c/session.mjs';

const html = '<h3>Field guide 🪶</h3><p>Start a\u00a0b.</p><p>Checklist.</p><ul><li><strong>Repeat</strong></li>' +
  '<li><strong>Repeat</strong></li><li>- literal \u2022 <cite>c\u00a0d</cite></li><li><code>e\u00a0f</code></li></ul><p>Last.</p>';
const plain = 'Field guide 🪶\nStart a\u00a0b.\n\nChecklist.\n- Repeat\n- Repeat\n- - literal \u2022 c\u00a0d\n- e\u00a0f\nLast.';

function inspect(text, markup) {
  const session = createSession();
  const admission = admitHtml(markup);
  const revision = session.accept(session.replace(makeCapture(text, markup)), admission);
  const align = createRichAlignment();
  const review = createWholeCleanup(session, align);
  return { admission, alignment: align(revision), review, view: review.inspect(revision), session };
}

test('flat hyphen profile consumes the exact LF layout with generated and literal markers separate', () => {
  const { admission, alignment } = inspect(plain, html);
  assert.equal(alignment.profile, flatListProfile);
  const segments = alignment.segments;
  assert(Object.isFrozen(segments));
  assert.equal(segments.at(-1).end, plain.length);
  assert(segments.every((segment,index) => segment.start === (segments[index - 1]?.end ?? 0)));
  const generated = segments.filter(segment => segment.kind === 'generated-prefix');
  assert.equal(generated.length, 4);
  assert(generated.every(segment => Object.isFrozen(segment) && segment.protected && segment.path === null &&
    plain.slice(segment.start,segment.end) === '- ' && !mappedContext(alignment, { start: segment.start, end: segment.end })));
  const gap = segments.find(segment => segment.kind === 'paragraph-gap');
  assert.equal(plain.slice(gap.start, gap.end), '\n\n');
  assert(gap.protected && gap.path === null);
  const literal = segments.find(segment => plain.slice(segment.start,segment.end) === '- literal \u2022 ');
  assert.deepEqual(literal.path,[3,2,0]);
  assert(!literal.protected);
  assert.equal(admission.exportHtml,html);
});

test('unchanged and changed drafts reproject the same profile and preserve protected technical and cited text', () => {
  const { view, alignment, review } = inspect(plain, html);
  const unchanged = unchangedRichDraft(view);
  const changed = transform(review,review.authorizeWhole(view).value).draft;
  assert.equal(view.eligibleCount,1);
  assert.equal(unchanged.plain,plain);
  assert.equal(unchanged.html,html);
  assert.equal(changed.plain,plain.replace('a\u00a0b','a b'));
  assert.equal(changed.html,html.replace('a\u00a0b','a b'));
  for (const draft of [unchanged,changed]) {
    const receiver=admitHtml(draft.html);
    assert(verifyRichOutput(draft,alignment,receiver));
    for (const profile of [paragraphProfile, undefined, 'other']) {
      assert(!verifyRichOutput(draft,{...alignment,profile},receiver));
    }
    assert(!verifyRichOutput(draft,alignment,admitHtml(draft.html.replace('<strong>Repeat','<b>Repeat').replace('</strong>','</b>'))));
  }
});

test('flat grammar refuses alternate markers, ending schemes, malformed scalars and incompatible markup', () => {
  const {admission}=inspect(plain,html);
  for(const variant of [plain.replace('\n- Repeat','\nRepeat'),plain.replace('\n- Repeat','\n- - Repeat'),
    plain.replace('\n- Repeat','\n\u2022 Repeat'),plain.replace('\n- - literal','\n- literal'),
    plain.replace('\n\n','\n'),plain.replace('\n\n','\n\n\n'),plain.replace('\n','\r\n'),
    '\n'+plain,plain+'\n',plain+'\ud800',plain.replace('a\u00a0b','a b')]){
    assert.equal(projectRich(admission.nodes,variant,flatListProfile).status,'inspection-only',variant);
    assert.equal(unchangedRichDraft(inspect(variant,html).view),null,variant);
  }
  for(const variant of [html.replaceAll('h3','h2'),html.replace('<p>Checklist.</p>','<p></p>'),
    html.replaceAll('<ul>','<ol>').replaceAll('</ul>','</ol>'),html.replace('<li><code>','<li><ul><li><code>').replace('</code></li>','</code></li></ul></li>'),
    html.replace('<ul>','<ul class="fixture">'),html.replace('<ul>','<!-- synthetic attribution --><ul>'),
    html.replace('<p>Checklist.', '<p style="color:blue" title="different order">Checklist.')]){
    assert.equal(unchangedRichDraft(inspect(plain,variant).view),null,variant);
  }
});

test('flat CRLF projection preserves exact original offsets, markers, and independent rich output', () => {
  const crlf = plain.replaceAll('\n', '\r\n');
  const lf = inspect(plain,html);
  const current = inspect(crlf,html);
  const { view, alignment, review, admission } = current;
  assert.equal(alignment.profile,flatListCrlfProfile);
  assert.deepEqual(admission.nodes,lf.admission.nodes);
  const offset = index => index + [...plain.slice(0,index)].filter(ch => ch === '\n').length;
  assert.deepEqual(alignment.segments,lf.alignment.segments.map(segment => ({
    ...segment,start:offset(segment.start),end:offset(segment.end),
  })));
  assert(alignment.segments.every(segment => [segment.start,segment.end]
    .every(index => !(crlf[index-1] === '\r' && crlf[index] === '\n'))));
  const unchanged = unchangedRichDraft(view);
  const transaction = review.authorizeWhole(view).value;
  const changed = transform(review,transaction).draft;
  assert.equal(unchanged.plain,crlf);
  assert.equal(unchanged.html,html);
  assert.equal(changed.plain,crlf.replace('a\u00a0b','a b'));
  assert.equal(changed.html,html.replace('a\u00a0b','a b'));
  for (const draft of [unchanged,changed]) {
    const reply=admitHtml(draft.html);
    assert(verifyRichOutput(draft,alignment,reply));
    assert(!verifyRichOutput(draft,lf.alignment,reply));
    assert(!verifyRichOutput(draft,{...alignment,profile:flatListProfile},reply));
  }
  current.session.restore();
  assert.equal(transform(review,transaction).ok,false);
});

test('flat CRLF only accepts its complete delimiter pattern within the unchanged bounds', () => {
  const crlf=plain.replaceAll('\n','\r\n');
  const { admission }=inspect(crlf,html);
  for (const variant of [plain,crlf.replace('\r\n','\n'),crlf.replace('\r\n','\r'),
    crlf.replace('\r\n\r\n','\r\n'),crlf.replace('\r\n\r\n','\r\n\r\n\r\n'),
    crlf.replace('\r\n- Repeat','\r\nRepeat'),crlf.replace('\r\n- Repeat','\r\n• Repeat'),
    crlf+'\r\n','\r\n'+crlf,crlf+'\ud800']) {
    assert.equal(projectRich(admission.nodes,variant,flatListCrlfProfile).status,'inspection-only',variant);
    if (variant !== plain) assert.equal(unchangedRichDraft(inspect(variant,html).view),null,variant);
  }
  assert.equal(projectRich(admission.nodes,'x'.repeat(alignmentLimits.units+1),flatListCrlfProfile).reason,'projection-limit');
  assert.equal(projectRich(admission.nodes,crlf,flatListProfile).status,'inspection-only');
  const many='<h3>H</h3><p>A</p><p>B</p><ul>'+'<li>Item</li>'.repeat(1950)+'</ul><p>Z</p>';
  const long='H\r\nA\r\n\r\nB'+'\r\n- Item'.repeat(1950)+'\r\nZ';
  const at=inspect(long,many);
  assert.equal(at.alignment.profile,flatListCrlfProfile);
  assert.equal(at.alignment.segments.at(-1).end,long.length);
});

test('ordinary legacy alignment has precedence and stale transactions cannot export', () => {
  const legacyPlain=plain.replace(/^[-] /gm,'').replace('\n\n','\n');
  const legacy=inspect(legacyPlain,html);
  assert.equal(legacy.alignment.status,'aligned');
  assert.equal(legacy.alignment.profile,undefined);
  const active=inspect(plain,html);
  const authorization=active.review.authorizeWhole(active.view).value;
  active.session.replace(makeCapture('Other','<p>Other</p>'));
  assert.equal(transform(active.review,authorization).ok,false);
});

test('item context preserves inherited protection and same-node neighbors at the marker seam', () => {
  const markup='<h3>Heading</h3><p>First</p><p>Second</p><ul dir="ltr"><li>a\u00a0b</li></ul><p>After</p>';
  const text='Heading\nFirst\n\nSecond\n- a\u00a0b\nAfter';
  const inherited=inspect(text,markup);
  assert.equal(inherited.alignment.profile,flatListProfile);
  assert.equal(inherited.view.eligibleCount,0);
  const split=inspect(text,markup.replace(' dir="ltr"','').replace('a\u00a0b','a\u00a0<b>b</b>'));
  assert.equal(split.alignment.profile,flatListProfile);
  assert.equal(split.view.eligibleCount,0);
});

test('flat profile handles a near-capacity admitted list and bounds both segments and input units', () => {
  const make = count => ({
    markup:'<h3>H</h3><p>A</p><p>B</p><ul>'+'<li>Repeat</li>'.repeat(count)+'</ul><p>Z</p>',
    text:'H\nA\n\nB'+'\n- Repeat'.repeat(count)+'\nZ',
  });
  const valid=make(1950);
  const near=inspect(valid.text,valid.markup);
  assert.equal(near.alignment.profile,flatListProfile);
  assert(near.admission.budget.nodes > 3900 && near.admission.budget.nodes <= 4000);
  assert(near.alignment.segments.length < alignmentLimits.segments);
  const missing=valid.text.replace('\n- Repeat','\nRepeat');
  assert.equal(projectRich(near.admission.nodes,missing,flatListProfile).status,'inspection-only');
  const large=make(2100);
  assert.equal(admitHtml(large.markup).reason,'node-limit');
  assert.equal(projectRich(near.admission.nodes, 'x'.repeat(alignmentLimits.units + 1),flatListProfile).reason,'projection-limit');
  // The browser can only supply parser-bounded nodes; exercise the independent projection ceiling directly.
  const overLimit=structuredClone(near.admission.nodes);
  overLimit[3].children.push(...structuredClone(overLimit[3].children));
  assert.equal(projectRich(overLimit,make(3900).text,flatListProfile).reason,'projection-limit');
});
