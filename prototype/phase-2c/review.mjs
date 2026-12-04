import { apply, createRevision, maxContextSpans, plan, profiles, scan, validatePlan } from '../../src/core/unicode/index.ts';
import { scalarBoundary } from './alignment.mjs';

function protection(text, alignment) {
  const spans = [];
  // A line containing these recognizable contexts is deliberately unavailable
  // for prose attestation. Imported markup also supplies protection, never eligibility.
  const sensitive = /(?:[@`<>\[\]{}\\_=|$^*~]|(?:^|\s)(?:#|[-+]\s|\d+[.)]\s)|\b\w+[A-Z]\w*\b|[\u00ab\u00bb\u061c\u200b-\u200f\u2018-\u201f\u202a-\u202f\u2060-\u206f\u2200-\u22ff\ufeff])/u;
  const metadata = /(?:https?:|www\.|mailto:|\b(?:doi|attribution|disclosure|provenance|citation|footnote|endnote)\s*:)/i;
  for (const line of text.matchAll(/[^\r\n]+/g)) {
    if (sensitive.test(line[0]) || metadata.test(line[0]) || /^(?: {2,}|\t)/.test(line[0])) {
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

export function mappedContext(alignment, finding) {
  let low = 0;
  let high = alignment.segments.length;
  const left = finding.start - 1;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (alignment.segments[middle].end <= left) low = middle + 1;
    else high = middle;
  }
  const part = alignment.segments[low];
  return part?.path && !part.protected && left >= part.start && finding.end + 1 <= part.end ? part : null;
}

const refusal = reason => Object.freeze({ ok: false, reason });

export function createReview(session) {
  let attestation = null;
  let view = null;
  let prepared = null;

  function discard() {
    attestation = null;
    view = null;
    prepared = null;
  }

  function active(viewToCheck) {
    return !!view && viewToCheck === view && session.current() === view.revision;
  }

  return {
    discard,
    cancelPlan() { prepared = null; },
    attest(revision, start, end) {
      discard();
      const text = revision?.capture.plain;
      if (!revision || session.current() !== revision || !text?.isWellFormed() ||
          !scalarBoundary(text, start) || !scalarBoundary(text, end) || start >= end) return false;
      attestation = Object.freeze({ revision, start, end });
      return true;
    },
    scan(revision, profile) {
      view = null;
      prepared = null;
      if (!revision || session.current() !== revision || revision.capture.plain === null || !profiles.includes(profile)) return null;
      const text = revision.capture.plain;
      const rich = revision.capture.html !== null;
      const alignment = revision.alignment?.status === 'aligned' ? revision.alignment : null;
      const eligible = profile === 'prose' && text.isWellFormed() && (!rich || alignment) && attestation?.revision === revision
        ? [{ start: attestation.start, end: attestation.end }] : [];
      const document = createRevision(text, { profile, eligibleProse: eligible, protectedSpans: protection(text, alignment) });
      const result = scan(document);
      const findings = result.findings.map(finding => Object.freeze({
        finding,
        selectable: result.status === 'complete' && finding.review === 'eligible' && (!rich || (alignment !== null && !!mappedContext(alignment, finding))),
      }));
      view = Object.freeze({ revision, document, result, findings: Object.freeze(findings), alignment });
      return view;
    },
    prepare(currentView, selected) {
      prepared = null;
      if (!active(currentView)) return refusal('stale-scan');
      if (!Array.isArray(selected) || !selected.length || selected.length > view.findings.length) return refusal('empty-or-invalid-selection');
      const selectable = new Set(view.findings.filter(item => item.selectable).map(({ finding }) => finding.id));
      if (selected.some(key => !selectable.has(key))) return refusal('selection-not-eligible');
      const proposed = plan(view.document, view.result, selected);
      if (!proposed.ok) return proposed;
      prepared = Object.freeze({ view, plan: proposed.value });
      return Object.freeze({ ok: true, value: prepared });
    },
    apply(transaction) {
      if (!prepared || transaction !== prepared || !active(transaction.view)) return refusal('stale-or-foreign-plan');
      const verified = validatePlan(view.document, transaction.plan);
      return verified.ok ? apply(view.document, verified.value) : verified;
    },
    current(transaction) {
      return !!prepared && transaction === prepared && active(transaction.view) && validatePlan(view.document, transaction.plan).ok;
    },
  };
}
