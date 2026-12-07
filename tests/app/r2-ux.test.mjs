import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWholeCleanup, cleanupWindows, exactCleanedText } from '../../app/whole-cleanup.mjs';
import { indexWindows } from '../../app/review.mjs';
import { validReviewBounds } from '../../app/presentation.mjs';
import { admitHtml } from '../../prototype/phase-2b/admission.mjs';
import { createSession, makeCapture, captureLimit } from '../../prototype/phase-2c/session.mjs';
import { transform, verifyReparse } from '../../prototype/phase-2c/transform.mjs';
import { longPlain, longRich } from '../fixtures/phase4a-r2.mjs';

function setup(plain, html = null) {
  const session = createSession();
  let revision = session.replace(makeCapture(plain, html));
  if (html !== null) revision = session.accept(revision, admitHtml(html));
  const review = createWholeCleanup(session);
  const view = review.inspect(revision);
  return { review, session, view };
}

function expectChanges(plain, edits) {
  const units = plain.split('');
  for (const offset of edits) {
    assert.equal(units[offset], '\u00a0');
    units[offset] = ' ';
  }
  return units.join('');
}

test('UX01 authentic inspection alone cannot apply and the issued capability is single-operation', () => {
  const { review, view } = setup('a\u00a0b');
  assert(!review.apply({ view, plan: {} }).ok);
  assert(!review.authorizeWhole({ ...view }).ok);
  const approved = review.authorizeWhole(view);
  assert(approved.ok && review.current(approved.value));
  assert(!review.authorizeWhole(view).ok);
  assert(!review.current({ ...approved.value }));
  assert.equal(transform(review, approved.value).draft.plain, 'a b');
  review.cancelPlan();
  assert(!review.apply(approved.value).ok);
  assert(!review.authorizeWhole(view).ok);
});

test('UX02 realistic full capture changes exactly four reviewed operation positions', () => {
  const expectedOffsets = [5, 2319, 4631, 4698];
  const { review, view } = setup(longPlain);
  assert.equal(longPlain.length, 4762);
  assert.deepEqual(view.result.findings.map(finding => finding.start), [...expectedOffsets, 4725, 4761]);
  assert.equal(view.eligibleCount, 4);
  const approved = review.authorizeWhole(view).value;
  assert.deepEqual(approved.plan.edits.map(edit => edit.start), expectedOffsets);
  const after = transform(review, approved).draft.plain;
  assert.equal(after, expectChanges(longPlain, expectedOffsets));
  assert(exactCleanedText(longPlain, after, approved.plan.edits));
  assert(!exactCleanedText(longPlain, after.replace('Route', 'Other'), approved.plan.edits));
  assert.equal(view.revision.capture.plain, longPlain);
  assert.equal(setup(after).view.result.findings.length, 2);
});

test('UX03 identical replacement and restore revoke private whole-input capabilities', () => {
  const { review, session, view } = setup('a\u00a0b');
  const original = view.revision;
  const first = review.authorizeWhole(view).value;
  const replacement = session.replace(original.capture);
  assert(!review.current(first));
  assert(!review.authorizeWhole(view).ok);
  const fresh = review.inspect(replacement);
  const second = review.authorizeWhole(fresh).value;
  assert(!review.apply(first).ok);
  assert(review.current(second));
  const restored = session.restore();
  assert.equal(restored.capture.plain, original.capture.plain);
  assert(!review.current(second));
  assert(!review.authorizeWhole(fresh).ok);
});

test('UX04 full-document guards preserve fenced contents, source statements, Markdown and technical expressions', () => {
  const lines = ['Ordinary a\u00a0b.', 'const a\u00a0b', 'Number x\u00a0y + 3', 'select a\u00a0b from table', '~~~js',
    'normally a\u00a0b', '~~~', 'after c\u00a0d.', '- listed a\u00a0b', 'Citation: a\u00a0b', 'https://example.invalid/a\u00a0b',
    'French a\u202fb or other a\u2002b.', '\u0060\u0060\u0060python', 'unclosed a\u00a0b'];
  const { review, view } = setup(lines.join('\r\n'));
  assert.equal(view.eligibleCount, 2);
  const prepared = review.authorizeWhole(view).value;
  assert.equal(transform(review, prepared).draft.plain,
    lines.map((line, index) => [0, 7].includes(index) ? line.replace('\u00a0', ' ') : line).join('\r\n'));
});

test('UX05 paired boundaries, overlap and combining segments preserve one real three-unit witness', () => {
  for (const suffix of ['\r\na\u00a0b', '😀a\u00a0b', 'e'+'\u0301'.repeat(4097)+'a\u00a0b']) {
    const input = 'x'.repeat(4095) + suffix;
    const windows = cleanupWindows(input);
    assert(windows.every(({ start, end }) => validReviewBounds(input, start, end)));
    const span = input.indexOf('\u00a0');
    assert(indexWindows(windows).covers(span - 1, span + 2));
    assert.equal(indexWindows(windows).units, input.length);
  }
  const seam = 'x'.repeat(4094) + 'a\u00a0b';
  assert.deepEqual(cleanupWindows(seam), [{ start: 0, end: 4096 }, { start: 4094, end: 4097 }]);
  assert(!indexWindows([{start:0,end:4096},{start:4096,end:4097}]).covers(4094,4097));
  const { review, view }=setup(seam);
  assert.deepEqual(review.authorizeWhole(view).value.plan.edits.map(edit=>edit.start),[4095]);
});

test('UX06 full capture limit, internal window and cumulative unit caps', () => {
  const max = 'x'.repeat(captureLimit - 3) + 'a\u00a0b';
  const { review, view } = setup(max);
  assert.equal(view.eligibleCount, 1);
  assert.equal(cleanupWindows(max).length, 513);
  assert.equal(review.authorizeWhole(view).value.plan.edits[0].start, captureLimit - 2);
  assert.equal(makeCapture(max + 'x', null), null);
  const syntheticLimit = 4096 + 1023 * 4094;
  const internal = cleanupWindows('a'.repeat(syntheticLimit));
  assert.equal(internal.length, 1024);
  assert.equal(indexWindows(internal).summedUnits, 4194304);
  assert.equal(cleanupWindows('a'.repeat(syntheticLimit + 1)), null);
});

test('UX07 combined context overflow and incomplete, malformed or unaligned inputs issue no plan', () => {
  const limited = setup('`x`\r\n'.repeat(9999) + 'a\u00a0b');
  assert(limited.view.blocked);
  const partial = setup('a\u00a0b '.repeat(10001));
  assert.equal(partial.view.result.status, 'finding-limit');
  for (const item of [limited, partial, setup('\ud800a\u00a0b'), setup('a\u00a0b','<p>a b</p>')]) {
    assert.equal(item.view.eligibleCount, 0);
    assert(!item.review.authorizeWhole(item.view).ok);
  }
});

test('UX08 long rich output independently reparses with exact style and recognized provenance', () => {
  const { review, view } = setup(longRich.plain,longRich.html);
  const transaction = review.authorizeWhole(view).value;
  assert.equal(transaction.plan.edits.length, 2);
  assert(transaction.plan.edits.at(-1).start > 4096);
  const draft = transform(review,transaction).draft;
  assert.equal(draft.plain,longRich.plain.replaceAll('\u00a0',' '));
  assert.equal(draft.html,longRich.html.replaceAll('\u00a0',' '));
  assert(verifyReparse(draft,admitHtml(draft.html)));
});

test('UX09 same-node protection preserves seams and linked, cited and disclosed text', () => {
  const plain = 'a\u00a0b a\u00a0b a\u00a0b a\u00a0b';
  const html = '<p>a\u00a0<em>b</em> <a href="https://example.invalid/">a\u00a0b</a> <cite>a\u00a0b</cite> <span data-disclosure="Synthetic">a\u00a0b</span></p>';
  const { review, view } = setup(plain, html);
  assert.equal(view.eligibleCount, 0);
  assert(!review.authorizeWhole(view).ok);
});
