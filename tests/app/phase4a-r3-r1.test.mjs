import assert from 'node:assert/strict';
import { test } from 'node:test';
import { admitHtml as historicalAdmission } from '../../prototype/phase-2b/admission.mjs';
import { makeCapture } from '../../prototype/phase-2c/session.mjs';
import { admitHtml } from '../../app/rich-policy/admission.mjs';
import { readWorkerResult, validateWorkerResponse } from '../../app/rich-policy/response.mjs';
import { cssParts, policyIdentity, styleCountLimit, styleValue } from '../../app/rich-policy/styles.mjs';
import { createSession } from '../../app/rich-policy/session.mjs';
import { transform } from '../../app/rich-policy/transform.mjs';
import { createRichAlignment, unchangedRichDraft, verifyRichOutput } from '../../app/rich-output.mjs';
import { createWholeCleanup } from '../../app/whole-cleanup.mjs';

const defaults = [
  ['font-variant-ligatures', 'normal', 'none'], ['font-variant-caps', 'normal', 'small-caps'],
  ['letter-spacing', 'normal', '1px'], ['word-spacing', '0px', '0'], ['text-indent', '0px', '-1px'],
  ['text-transform', 'none', 'uppercase'], ['orphans', '2', '1'], ['widows', '2', '20'],
  ['text-decoration-color', 'initial', 'transparent'], ['text-decoration-style', 'initial', 'double'],
  ['text-decoration-thickness', 'initial', '1px'], ['-webkit-text-stroke-width', '0px', '1px'],
  ['float', 'none', 'left'], ['display', 'inline !important', 'none !important'],
];

const styled = (tag, css, text = 'Notes') => `<${tag} style="${css}">${text}</${tag}>`;

function pair(plain, html) {
  const session = createSession();
  const revision = session.accept(session.replace(makeCapture(plain, html)), admitHtml(html));
  const alignmentFor = createRichAlignment();
  const review = createWholeCleanup(session, alignmentFor);
  return { session, revision, review, view: review.inspect(revision), alignment: alignmentFor(revision) };
}

test('R3-R1 all 14 new styles retain their exact typed values, order and canonical HTML', () => {
  const declarations = defaults.map(([property, supported]) => `${property}: ${supported}`).join('; ');
  const source = styled('span', declarations);
  const admitted = admitHtml(source);
  assert.deepEqual(admitted.nodes[0].styles, defaults.map(item => item.slice(0, 2)));
  assert.equal(admitted.exportHtml, source);
  assert.deepEqual(Object.keys(admitted.issues), []);
  assert.equal(styleCountLimit, 26);
  assert(validateWorkerResponse(admitted));
  assert.deepEqual(cssParts('span', 'display', 'inline !important'), ['inline', 'important']);
});

test('R3-R1 alternatives, surplus declarations, priority and other tag contexts withhold rich output', () => {
  for (const [property, , rejected] of defaults) {
    const source = styled('span', `${property}: ${rejected}`);
    assert.equal(admitHtml(source).issues['style-declaration'], 1);
    assert(!unchangedRichDraft(pair('Notes', source).view));
  }
  for (const [tag, style] of [
    ['div','float: none'], ['b','display: inline !important'], ['span','display: inline'],
    ['span','display: inline !IMPORTANT'], ['span','display: inline  !important'],
    ['span','color: red !important'], ['span','display: inline !important; display: inline !important'],
    ['span','font-variant: normal'], ['span','visibility: hidden'], ['span','opacity: 0'],
    ['span','background: url(https://fixture.invalid/)'], ['span','--name: initial'],
  ]) assert(!unchangedRichDraft(pair('Notes', styled(tag, style)).view), style);
  assert.equal(styleValue('p', 'word-spacing', '0px'), '0px');
});

test('R3-R1 wire identity, model fields, priority context and export consistency fail closed', () => {
  const response = admitHtml(styled('span', 'display: inline !important'));
  assert.equal(readWorkerResult({ policy: policyIdentity, result: response }),response);
  for (const foreign of [null, response, { policy: 'other', result: response },
    { policy: policyIdentity, result: response, extra: 1 },
    { policy: policyIdentity, result: { ...response, issues: null } },
    { policy: policyIdentity, result: { ...response, exportHtml: '' } }]) {
    assert.equal(readWorkerResult(foreign), null);
  }
  const lostContext = structuredClone(response);
  lostContext.nodes[0].tag = 'p';
  lostContext.exportHtml = lostContext.exportHtml.replaceAll('span','p');
  assert(!validateWorkerResponse(lostContext));
  const lostPriority = structuredClone(response);
  lostPriority.nodes[0].styles[0][1] = 'inline';
  assert(!validateWorkerResponse(lostPriority));
});

test('R3-R1 extended separator proof permits only exact attribute value bytes and supported syntax', () => {
  const css = 'display: inline !important; color: rgb(0, 0, 0); font-family: &quot;Times New Roman&quot;';
  const source = styled('span', css + ';');
  const accepted = pair('Notes', source);
  assert.equal(accepted.alignment.sourceEquivalence, 'css-separators');
  assert(verifyRichOutput(unchangedRichDraft(accepted.view), accepted.alignment, admitHtml(styled('span', css))));
  for (const altered of [css.replaceAll('&quot;', '&#34;'), css.replace('0, 0, 0', '0,0,0'),
    css.replace('inline !important','inline  !important'), css + ';;', ' ' + css]) {
    assert.notEqual(pair('Notes', styled('span', altered)).alignment.status, 'aligned', altered);
  }
  assert.notEqual(pair('Notes', '<span data-local="a" style="' + css + ';">Notes</span>').alignment.status, 'aligned');
});

test('R3-R1 unchanged and cleaned outputs require an independently equal professional model', () => {
  const plain = 'a\u00a0b and c\u00a0d';
  const source = styled('span', 'display: inline !important; float: none', 'a\u00a0b and <cite>c\u00a0d</cite>');
  const { alignment, view, review } = pair(plain, source);
  const unchanged = unchangedRichDraft(view);
  const changed = transform(review, review.authorizeWhole(view).value).draft;
  assert.equal(changed.plain, 'a b and c\u00a0d');
  assert.equal(changed.html, source.replace('a\u00a0b', 'a b'));
  for (const draft of [unchanged, changed]) {
    assert(verifyRichOutput(draft, alignment, admitHtml(draft.html)));
    assert(!verifyRichOutput(draft, alignment, admitHtml(draft.html.replace('; float: none',''))));
  }
  assert.equal(pair('a b', styled('span', 'float: none', 'a\u00a0b')).alignment.reason, 'flavor-mismatch');
});

test('R3-R1 historic admissible, refused and provenance models retain parity', () => {
  for (const source of ['', '<p style="color: blue">a</p>', '<p><cite>Note</cite></p>',
    '<p><!--disclosure-->a</p>', '<template><cite>Note</cite></template>',
    '<p data-disclosure="Credit"><b>a</b></p>', '<span id="unrecognized">a</span>',
    '<ol start="-999"><li value="999">a</li></ol>', '<p style="font-size: 2000px">a</p>',
    '<a href="javascript:invalid">a</a>', '<p><img alt="synthetic"></p>', '<p x="1" x="2">a</p>']) {
    assert.deepEqual(admitHtml(source), historicalAdmission(source), source);
  }
});

test('R3-R1 positive and extreme numbering stays exact and generated markers stay refused', () => {
  const text = 'One\r\nTwo\r\nThree\r\n• literal';
  for (const [start, value] of [[1,2], [3,7], [-999,999]]) {
    const html = `<ol start="${start}" style="word-spacing: 0px"><li>One<ol><li value="${value}">Two</li><li>Three</li></ol></li><li>• literal</li></ol>`;
    assert.equal(unchangedRichDraft(pair(text, html).view).html, html);
    for (const bad of ['1. '+text, text.replace('Two','  Two'),text.replace('Three','Two\r\nThree')]) {
      assert.equal(unchangedRichDraft(pair(bad, html).view), null);
    }
  }
});
