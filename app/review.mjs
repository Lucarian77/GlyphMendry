import { apply, createRevision, maxContextSpans, plan, profiles, scan, validatePlan } from '../src/core/unicode/index.ts';
import { mappedContext } from '../prototype/phase-2c/review.mjs';
import { validReviewBounds } from './presentation.mjs';

export const windowLimits = Object.freeze({ count: 1024, summedUnits: 4194304 });

// Kept in parity with the private prototype policy to preserve historical builds.
export function protection(text, alignment, protectAdditionalLine) {
  const spans = [];
  // A line containing these recognizable contexts is deliberately unavailable
  // for prose attestation. Imported markup also supplies protection, never eligibility.
  const sensitive = /(?:[@`<>\[\]{}\\_=|$^*~]|(?:^|\s)(?:#|[-+]\s|\d+[.)]\s)|\b\w+[A-Z]\w*\b|[\u00ab\u00bb\u061c\u200b-\u200f\u2018-\u201f\u202a-\u202f\u2060-\u206f\u2200-\u22ff\ufeff])/u;
  const metadata = /(?:https?:|www\.|mailto:|\b(?:doi|attribution|disclosure|provenance|citation|footnote|endnote)\s*:)/i;
  for (const line of text.matchAll(/[^\r\n]+/g)) {
    if (protectAdditionalLine?.(line[0]) || sensitive.test(line[0]) || metadata.test(line[0]) || /^(?: {2,}|\t)/.test(line[0])) {
      spans.push({ start: line.index, end: line.index + line[0].length, kind: 'other' });
      if (spans.length >= maxContextSpans) return [{ start: 0, end: text.length, kind: 'other' }];
    }
  }
  for (const part of alignment?.segments ?? []) {
    if (part.protected) spans.push({ start: part.start, end: part.end, kind: 'other' });
  }
  spans.sort((left, right) => left.start - right.start);
  const merged = [];
  for (const span of spans) {
    const last = merged.at(-1);
    if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
    else merged.push(span);
  }
  return merged.length < maxContextSpans ? merged : [{ start: 0, end: text.length, kind: 'other' }];
}

const failure = (reason, view) => ({ ok: false, reason, view });

export function indexWindows(windows) {
  const union = [];
  const widest = [];
  let summedUnits = 0;
  for (const range of windows) {
    summedUnits += range.end - range.start;
    const last = union.at(-1);
    if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
    else union.push({ start: range.start, end: range.end });
    const widestSoFar = widest.at(-1);
    widest.push(!widestSoFar || range.end > widestSoFar.end ? range : widestSoFar);
  }
  function covers(start, end) {
    let lower = 0;
    let upper = windows.length;
    while (lower < upper) {
      const middle = (lower + upper) >>> 1;
      if (windows[middle].start <= start) lower = middle + 1;
      else upper = middle;
    }
    return lower > 0 && widest[lower - 1].end >= end;
  }
  return { union, summedUnits, covers, units: union.reduce((sum, range) => sum + range.end - range.start, 0) };
}

export function createProfessionalReview(session) {
  let inspection = null;
  let view = null;
  let prepared = null;

  function discard() {
    inspection = view = prepared = null;
  }

  function active(candidate) {
    return view !== null && candidate === view && session.current() === inspection.revision;
  }

  function rebuild(windows, contextBlocked = false) {
    const { revision, text, alignment, protectedSpans, profile } = inspection;
    const index = indexWindows(windows);
    contextBlocked ||= index.union.length + protectedSpans.length > maxContextSpans;
    const document = createRevision(text, { profile, protectedSpans, eligibleProse: contextBlocked ? [] : index.union });
    const result = scan(document);
    const rich = revision.capture.html !== null;
    let unreviewed = 0;
    const findings = result.findings.map(finding => {
      if (!index.covers(finding.start, finding.end)) unreviewed++;
      const witnessed = index.covers(finding.start - 1, finding.end + 1);
      return Object.freeze({ finding, witnessed, selectable: !contextBlocked && witnessed &&
        result.status === 'complete' && finding.review === 'eligible' && (!rich || !!alignment && !!mappedContext(alignment, finding)) });
    });
    prepared = null;
    view = Object.freeze({ revision, document, result, alignment, findings: Object.freeze(findings), contextBlocked,
      coverage: Object.freeze({ windows: Object.freeze(windows), units: index.units, summedUnits: index.summedUnits,
        covers: index.covers, unreviewed }) });
    return view;
  }

  function allows(candidate, edit) {
    return !candidate.contextBlocked && candidate.result.status === 'complete' &&
      candidate.coverage.covers(edit.start - 1, edit.end + 1) &&
      (candidate.revision.capture.html === null || !!candidate.alignment && !!mappedContext(candidate.alignment, edit));
  }

  function reviewed(transaction) {
    if (!prepared || prepared !== transaction || !active(transaction.view) ||
        !transaction.plan.edits.every(edit => allows(view, edit))) return failure('stale-or-foreign-plan', view);
    return validatePlan(view.document, transaction.plan);
  }

  return {
    discard,
    cancelPlan() { prepared = null; },
    scan(revision, profile) {
      discard();
      if (!revision || session.current() !== revision || revision.capture.plain === null || !profiles.includes(profile)) return null;
      const text = revision.capture.plain;
      const alignment = revision.alignment?.status === 'aligned' ? revision.alignment : null;
      inspection = { revision, text, alignment, profile, protectedSpans: protection(text, alignment),
        authorizable: text.isWellFormed() && (revision.capture.html === null || alignment !== null) };
      return rebuild([]);
    },
    confirm(candidate, start, end) {
      if (!active(candidate)) return failure('stale-scan', view);
      prepared = null;
      if (!inspection.authorizable || candidate.result.status !== 'complete' ||
          !['prose','inspect-only'].includes(inspection.profile) || !validReviewBounds(inspection.text, start, end)) {
        return failure('invalid-range', view);
      }
      const { windows, summedUnits } = view.coverage;
      if (windows.some(window => window.start === start && window.end === end)) return failure('duplicate-range', view);
      if (windows.length === windowLimits.count || summedUnits + end - start > windowLimits.summedUnits) {
        return failure('window-limit', view);
      }
      const next = [...windows, Object.freeze({ start, end })]
        .sort((left, right) => left.start - right.start || left.end - right.end);
      const { union } = indexWindows(next);
      if (union.length + inspection.protectedSpans.length > maxContextSpans) {
        return failure('context-limit', rebuild(windows, true));
      }
      inspection.profile = 'prose';
      return { ok: true, view: rebuild(next) };
    },
    remove(candidate, witness) {
      if (!active(candidate) || !candidate.coverage.windows.includes(witness)) return null;
      return rebuild(candidate.coverage.windows.filter(window => window !== witness));
    },
    clear(candidate) {
      return active(candidate) ? rebuild([]) : null;
    },
    prepare(candidate, selected) {
      prepared = null;
      if (!active(candidate)) return failure('stale-scan', view);
      if (!Array.isArray(selected) || !selected.length || selected.length > view.findings.length ||
          new Set(selected).size !== selected.length) return failure('empty-or-invalid-selection', view);
      const selectable = new Set(view.findings.filter(item => item.selectable && allows(view, item.finding)).map(row => row.finding.id));
      if (selected.some(id => !selectable.has(id))) return failure('selection-not-eligible', view);
      const proposed = plan(view.document, view.result, selected);
      if (!proposed.ok) return proposed;
      prepared = Object.freeze({ view, plan: proposed.value });
      return Object.freeze({ ok: true, value: prepared });
    },
    apply(transaction) {
      const verified = reviewed(transaction);
      return verified.ok ? apply(view.document, verified.value) : verified;
    },
    current(transaction) { return reviewed(transaction).ok; },
  };
}
