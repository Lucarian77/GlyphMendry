import assert from 'node:assert/strict';
import test from 'node:test';
import { admitHtml } from '../../prototype/phase-2b/admission.mjs';
import { createReview } from '../../prototype/phase-2c/review.mjs';
import { createSession, makeCapture } from '../../prototype/phase-2c/session.mjs';
import { transform, verifyReparse } from '../../prototype/phase-2c/transform.mjs';

function setup(plain, html) {
  const session = createSession();
  let revision = session.replace(makeCapture(plain, html));
  if (html !== null) revision = session.accept(revision, admitHtml(html));
  const review = createReview(session);
  assert(review.attest(revision, 0, plain.length));
  const view = review.scan(revision, 'prose');
  return { session, revision, review, view };
}

test('keeps style order, attribute values, citations, links and unselected content', () => {
  const plain = '😀 a\u00a0b c\u00a0d ref';
  const html = '<p title="quoted &quot;sample&quot;" style="font-family: Georgia; color: blue">' +
    '😀 <strong>a\u00a0b</strong> <em>c\u00a0d</em> <a href="https://fixture.invalid/" data-citation="synthetic">ref</a></p>';
  const { review, revision, view } = setup(plain, html);
  const choices = view.findings.filter(item => item.selectable);
  assert.equal(choices.length, 2);
  const selected = review.prepare(view, [choices[0].finding.id]);
  const result = transform(review, selected.value);
  assert(result.ok);
  assert.equal(result.draft.plain, '😀 a b c\u00a0d ref');
  assert.equal(result.draft.html, html.replace('a\u00a0b', 'a b'));
  assert(verifyReparse(result.draft, admitHtml(result.draft.html)));
  assert.equal(revision.capture.plain, plain);
  assert.equal(revision.capture.html, html);
});

test('all edits validate before transformation across multiple text nodes and a structural CRLF', () => {
  const { review, view } = setup('a\u00a0b\r\nc\u00a0d a\u00a0b',
    '<h2>a\u00a0b</h2><p><b>c\u00a0d</b> a\u00a0b</p>');
  const ids = view.findings.map(item => item.finding.id);
  assert.equal(review.prepare(view, [...ids, 'fabricated']).ok, false);
  const selected = review.prepare(view, ids).value;
  const transformed = transform(review, selected);
  assert.equal(transformed.draft.plain, 'a b\r\nc d a b');
  assert.equal(transformed.draft.html, '<h2>a b</h2><p><b>c d</b> a b</p>');
});

test('rejects structurally changed, lossy, withheld and malformed second worker replies', () => {
  const { review, view } = setup('a\u00a0b', '<p><b>a\u00a0b</b></p>');
  const selected = review.prepare(view, [view.findings[0].finding.id]).value;
  const { draft } = transform(review, selected);
  for (const reply of [
    null, admitHtml('<p><em>a b</em></p>'), admitHtml('<p><b>Different</b></p>'),
    admitHtml('<p><b>a b</b></p><template><cite>Withheld</cite></template>'),
    admitHtml('<p><b>a b</b></p><img alt="Loss">'),
    { ...admitHtml(draft.html), issues: null },
    { ...admitHtml(draft.html), exportHtml: '<p>Forged</p>' },
  ]) assert.equal(verifyReparse(draft, reply), false);
});

test('plain-only transforms retain format absence and cannot produce an HTML fallback', () => {
  const { review, view } = setup('a\u00a0b', null);
  const choice = review.prepare(view, [view.findings[0].finding.id]).value;
  assert.deepEqual(transform(review, choice), { ok: true, draft: { plain: 'a b', html: null } });
});

test('mismatched or recognized-provenance-loss rich content is inspection-only with no downgrade', () => {
  for (const html of ['<p>a b</p>', '<p>a\u00a0b</p><template><cite>Hidden</cite></template>']) {
    const { review, view } = setup('a\u00a0b', html);
    assert.equal(review.prepare(view, [view.findings[0].finding.id]).ok, false);
  }
});

test('restore during prepared output retains original bytes and invalidates the old transaction', () => {
  const { session, review, revision, view } = setup('a\u00a0b', '<p>a&nbsp;b</p>');
  const selected = review.prepare(view, [view.findings[0].finding.id]).value;
  assert(transform(review, selected).ok);
  const fresh = session.restore();
  assert.equal(fresh.capture.html, '<p>a&nbsp;b</p>');
  assert.equal(fresh.capture, revision.capture);
  assert.notEqual(fresh.id, revision.id);
  assert.equal(review.current(selected), false);
  assert.equal(transform(review, selected).ok, false);
});

test('no-edit content yields no selection, transformation or synthetic HTML result', () => {
  const { review, view } = setup('plain words', '<p>plain words</p>');
  assert.equal(view.findings.length, 0);
  assert.equal(review.prepare(view, []).ok, false);
});
