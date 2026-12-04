import assert from 'node:assert/strict';
import test from 'node:test';
import { admitHtml } from '../../prototype/phase-2b/admission.mjs';
import { clipboardFragment } from '../../prototype/phase-2c/alignment.mjs';
import { createReview } from '../../prototype/phase-2c/review.mjs';
import { createSession, makeCapture } from '../../prototype/phase-2c/session.mjs';

function fixture(text, html = null) {
  const session = createSession();
  let revision = session.replace(makeCapture(text, html));
  if (html !== null) revision = session.accept(revision, admitHtml(clipboardFragment(html)));
  return { session, revision, review: createReview(session) };
}

test('inspection and typed profiles never authorize a correction without explicit attestation', () => {
  const { revision, review } = fixture('a\u00a0b');
  assert.equal(review.scan(revision, 'prose').findings[0].selectable, false);
  assert(review.attest(revision, 0, 3));
  for (const profile of ['inspect-only', 'source-code', 'markdown']) {
    assert.equal(review.scan(revision, profile).findings[0].selectable, false);
  }
  assert.equal(review.scan(revision, 'prose').findings[0].selectable, true);
});

test('attestation must contain each neighboring code unit and avoid split scalars', () => {
  const { revision, review } = fixture('😀a\u00a0b');
  assert.equal(review.attest(revision, 1, 5), false);
  assert(review.attest(revision, 3, 5));
  assert.equal(review.scan(revision, 'prose').findings[0].selectable, false);
  assert(review.attest(revision, 2, 5));
  const result = review.scan(revision, 'prose');
  assert.equal(result.findings[0].finding.start, 3);
  assert.equal(result.findings[0].selectable, true);
});

test('a review applies only explicit individual selections and validates its plan identity', () => {
  const { revision, review } = fixture('a\u00a0b c\u00a0d');
  assert(review.attest(revision, 0, 7));
  const view = review.scan(revision, 'prose');
  const [first, second] = view.findings.map(item => item.finding.id);
  assert.equal(review.prepare(view, []).ok, false);
  assert.equal(review.prepare(view, [first, first]).ok, false);
  const chosen = review.prepare(view, [second]);
  assert(chosen.ok);
  assert.equal(review.apply({ ...chosen.value }).ok, false);
  assert.equal(review.apply(chosen.value).value.revision.text, 'a\u00a0b c d');
  assert.equal(revision.capture.plain, 'a\u00a0b c\u00a0d');
});

test('new scan, restored and same-text replacement invalidate old plan capabilities and repeated IDs', () => {
  const { session, revision, review } = fixture('a\u00a0b');
  review.attest(revision, 0, 3);
  const first = review.scan(revision, 'prose');
  const key = first.findings[0].finding.id;
  const selected = review.prepare(first, [key]).value;
  const rescanned = review.scan(revision, 'prose');
  assert.equal(review.prepare(first, [key]).ok, false);
  assert.equal(review.apply(selected).ok, false);
  assert.equal(rescanned.findings[0].finding.id, key);
  const restored = session.restore();
  assert.equal(review.scan(restored, 'prose').findings[0].selectable, false);
  const replacement = session.replace(makeCapture('a\u00a0b', null));
  assert.equal(review.scan(replacement, 'prose').findings[0].selectable, false);
});

test('nested formatting protection, links, identifiers, code, math, bidi and shaping override attestation', () => {
  for (const text of ['<tag> a\u00a0b', 'a\u00a0b user_id', 'a\u00a0b www.fixture.invalid', 'a\u00a0b `sample`',
    'x = a\u00a0b', 'RTL\u200f a\u00a0b', 'Persian\u200c a\u00a0b', '«a\u00a0b»', '[1] a\u00a0b',
    '*a\u00a0b*', 'disclosure: a\u00a0b', 'a\u00a0b HTTPS://fixture.invalid']) {
    const { revision, review } = fixture(text);
    review.attest(revision, 0, text.length);
    assert(review.scan(revision, 'prose').findings.every(item => !item.selectable), text);
  }
  const html = '<p><a href="https://fixture.invalid/"><cite><strong>a\u00a0b</strong></cite></a> <code>c\u00a0d</code> e\u00a0f</p>';
  const plain = 'a\u00a0b c\u00a0d e\u00a0f';
  const { revision, review } = fixture(plain, html);
  assert.equal(revision.alignment.status, 'aligned');
  review.attest(revision, 0, plain.length);
  assert.deepEqual(review.scan(revision, 'prose').findings.map(item => item.selectable), [false, false, true]);
});

test('unknown alignment, cross-node neighbors, and mixed-script adjacency remain inspection-only', () => {
  for (const [plain, html] of [
    ['a\u00a0b', '<b>a</b>\u00a0<i>b</i>'], ['a\u00a0b', '<p>a b</p>'], ['a\u00a0b', ''],
    ['a\u00a0b', '<p class="unknown">a\u00a0b</p>'], ['α\u00a0b', '<p>α\u00a0b</p>'],
  ]) {
    const { revision, review } = fixture(plain, html);
    review.attest(revision, 0, plain.length);
    assert(review.scan(revision, 'prose').findings.every(item => !item.selectable), html);
  }
});

test('incomplete scan refuses selection instead of authorizing the scanned prefix', () => {
  const text = 'a\u00a0b '.repeat(10001);
  const { revision, review } = fixture(text);
  assert(review.attest(revision, 0, text.length));
  const scan = review.scan(revision, 'prose');
  assert.equal(scan.result.status, 'finding-limit');
  assert.equal(review.prepare(scan, [scan.findings[0].finding.id]).ok, false);
});
