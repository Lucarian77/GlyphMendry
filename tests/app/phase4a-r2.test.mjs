import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adjacentWindow, reviewRange, validReviewBounds } from '../../app/presentation.mjs';
import { createProfessionalReview, windowLimits } from '../../app/review.mjs';
import { admitHtml } from '../../prototype/phase-2b/admission.mjs';
import { createReview } from '../../prototype/phase-2c/review.mjs';
import { createSession, makeCapture } from '../../prototype/phase-2c/session.mjs';
import { transform, verifyReparse } from '../../prototype/phase-2c/transform.mjs';

function setup(text, html = null, profile = 'inspect-only') {
  const session = createSession();
  let revision = session.replace(makeCapture(text, html));
  if (html !== null) revision = session.accept(revision, admitHtml(html));
  const review = createProfessionalReview(session);
  return { session, revision, review, view: review.scan(revision, profile) };
}

function confirm(review, view, start, end) {
  const result = review.confirm(view, start, end);
  assert(result.ok, result.reason);
  return result.view;
}

const eligible = view => view.findings.filter(row => row.selectable).map(row => row.finding.id);

test('R2 disjoint ranges preserve exact unreviewed later text and authentic plan identity', () => {
  let text = 'a\u00a0b ' + 'x'.repeat(4105) + 'a\u00a0b ';
  text += 'x'.repeat(4179 - text.length) + 'a\u00a0b';
  assert.deepEqual([...text.matchAll(/\u00a0/g)].map(match => match.index), [1, 4110, 4180]);
  const { review, view } = setup(text);
  const early = confirm(review, view, 0, 4);
  const both = confirm(review, early, 4109, 4112);
  assert.equal(both.coverage.units, 7);
  assert.equal(both.coverage.unreviewed, 1);
  assert.equal(review.prepare(early, eligible(early)).reason,'stale-scan');
  const result = transform(review, review.prepare(both,eligible(both)).value);
  assert(result.ok);
  assert.equal(result.draft.plain,text.replace('\u00a0',' ').replace('\u00a0',' '));
  assert.equal(view.revision.capture.plain,text);
});

test('R2 adjacent witnesses cannot form a seam correction and overlapping witnesses deduplicate', () => {
  const { review, view } = setup('xa\u00a0by');
  const left = confirm(review, view, 0, 3);
  const adjacent = confirm(review, left, 3, 5);
  assert.equal(adjacent.coverage.units,5);
  assert.equal(adjacent.findings[0].finding.review,'eligible');
  assert.equal(eligible(adjacent).length,0);
  const wide = confirm(review, adjacent, 1, 5);
  const nested = confirm(review, wide, 1, 4);
  assert.equal(eligible(nested).length,1);
  assert.equal(review.confirm(nested,1,4).reason,'duplicate-range');
  const old = review.prepare(nested,eligible(nested)).value;
  const removeOne = review.remove(nested,nested.coverage.windows.find(window=>window.start===1 && window.end===5));
  assert.equal(eligible(removeOne).length,1);
  const neither = review.remove(removeOne, removeOne.coverage.windows.find(window=>window.start===1));
  assert.equal(eligible(neither).length,0);
  assert.equal(review.current(old),false);
  assert.equal(review.apply(old).reason,'stale-or-foreign-plan');
});

test('R2 whole-document protection matches the historical adapter, including a marker outside the window', () => {
  for (const text of ['x'.repeat(4100)+'a\u00a0b ' + 'x'.repeat(500)+' [code]', 'a\u00a0b','`a\u00a0b`','a\u00a0b\r\nCitation: a\u00a0b']) {
    const { session, revision, review, view } = setup(text);
    const found = text.indexOf('\u00a0');
    const old = createReview(session);
    assert(old.attest(revision,found - 1,found + 2));
    const expected = old.scan(revision,'prose').findings.map(row=>[row.finding.start,row.finding.review,row.selectable]);
    assert.deepEqual(confirm(review,view,found - 1,found + 2).findings.map(row=>[row.finding.start,row.finding.review,row.selectable]),expected);
  }
});

test('R2 rich same-node projection, exact retained markup and provenance', () => {
  const text='a\u00a0b c\u00a0d x\u00a0y';
  const html='<p><strong>a\u00a0b</strong> c\u00a0<em>d</em> <cite>x\u00a0y</cite></p>';
  const { review, view }=setup(text,html);
  const one=confirm(review,view,0,7);
  const result=confirm(review,one,6,text.length);
  assert.deepEqual(result.findings.filter(row=>row.selectable).map(row=>row.finding.start),[1]);
  const draft=transform(review,review.prepare(result,eligible(result)).value).draft;
  assert.equal(draft.plain,text.replace('\u00a0',' '));
  assert.equal(draft.html,html.replace('\u00a0',' '));
  assert(verifyReparse(draft,admitHtml(draft.html)));
});

test('R2 exact 1,024 windows and summed-length budget reject the next distinct range', () => {
  const text='x'.repeat(5200);
  const { review, view: initial }=setup(text);
  let view=initial;
  for(let i=0;i<windowLimits.count;i++) view=confirm(review,view,i,i+4096);
  assert.equal(view.coverage.summedUnits,windowLimits.summedUnits);
  assert.equal(view.coverage.windows.length,1024);
  assert.equal(review.confirm(view,1024,5120).reason,'window-limit');
  assert.equal(review.confirm(view,0,4096).reason,'duplicate-range');
  assert.equal(view.coverage.units,5119);
});

test('R2 combined context overflow suspends edits and keeps all protection', () => {
  const text='`c`\n'.repeat(9999)+'a\u00a0b gap c\u00a0d';
  const { review, view }=setup(text);
  const start=text.indexOf('\u00a0')-1;
  const one=confirm(review,view,start,start+3);
  const prepared=review.prepare(one,eligible(one)).value;
  const refused=review.confirm(one,text.length-3,text.length);
  assert.equal(refused.reason,'context-limit');
  assert(refused.view.contextBlocked);
  assert.equal(refused.view.coverage.windows.length,1);
  assert.equal(refused.view.document.context.protectedSpans.length,9999);
  assert.equal(eligible(refused.view).length,0);
  assert(!review.current(prepared));
  assert.equal(review.remove(refused.view,refused.view.coverage.windows[0]).contextBlocked,false);
});

test('R2 removing a bridge also checks the context cap when the union splits', () => {
  const text='`c`\n'.repeat(9999)+'a\u00a0b gap c\u00a0d';
  const {review,view}=setup(text);
  const start=text.indexOf('\u00a0')-1;
  const bridge=confirm(review,view,start,text.length);
  const one=confirm(review,bridge,start,start+3);
  const both=confirm(review,one,text.length-3,text.length);
  const remaining=review.remove(both,bridge.coverage.windows[0]);
  assert.equal(remaining.coverage.windows.length,2);
  assert(remaining.contextBlocked);
  assert.equal(eligible(remaining).length,0);
});

test('R2 maximum capture and late windows preserve scalar, CRLF and long combining boundaries', () => {
  const text='x'.repeat(4095)+'\r\n😀e'+'\u0301'.repeat(4100)+'tail';
  assert(!validReviewBounds(text,0,4096));
  assert(!validReviewBounds(text,4098,4100));
  const first=adjacentWindow(text);
  assert.deepEqual(first,{start:0,end:4095});
  const second=adjacentWindow(text,first);
  assert(validReviewBounds(text,second.start,second.end));
  const max='x'.repeat(2097152-3)+'a\u00a0b';
  const { review, view }=setup(max);
  assert.equal(reviewRange(max,max.length-3,max.length,max.length).displayed,'a\u00a0b');
  assert.equal(eligible(confirm(review,view,max.length-3,max.length)).length,1);
});

test('R2 fresh inspection identity, malformed and protected profiles fail closed', () => {
  for (const [text, html, profile] of [['a\u00a0b',null,'source-code'],['a\u00a0b',null,'markdown'],['a\u00a0b','<p>a b</p>','prose'],['\ud800a\u00a0b',null,'inspect-only'],['a\u00a0b '.repeat(10001),null,'inspect-only']]) {
    const { review, view }=setup(text,html,profile);
    assert.equal(review.confirm(view,0,3).reason,'invalid-range');
    assert.equal(eligible(view).length,0);
  }
  const { review, view, session, revision }=setup('a\u00a0b');
  const approved=confirm(review,view,0,3);
  const prepared=review.prepare(approved,eligible(approved)).value;
  const fresh=review.scan(revision,'prose');
  assert.equal(fresh.coverage.windows.length,0);
  assert.equal(review.confirm(approved,0,3).reason,'stale-scan');
  assert(!review.current(prepared));
  session.replace(makeCapture('a\u00a0b',null));
  assert.equal(review.confirm(fresh,0,3).reason,'stale-scan');
});
