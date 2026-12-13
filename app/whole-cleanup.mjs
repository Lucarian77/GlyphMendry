import { apply, createRevision, maxContextSpans, plan, scan, validatePlan } from '../src/core/unicode/index.ts';
import { scalarBoundary } from '../prototype/phase-2c/alignment.mjs';
import { mappedContext } from '../prototype/phase-2c/review.mjs';
import { captureLimit } from '../prototype/phase-2c/session.mjs';
import { excerptLimit } from './presentation.mjs';
import { indexWindows, protection, windowLimits } from './review.mjs';

export const cleanupScope = 'Use Clean text for ordinary writing. It replaces supported no-break spaces between basic A–Z letters with regular spaces throughout the entire paste, including text outside the preview. Other detected characters stay unchanged. For code or technical notation, copy unchanged text instead.';

function safeBoundary(text, offset) {
  return scalarBoundary(text, offset) && !(text[offset - 1] === '\r' && text[offset] === '\n');
}

export function cleanupWindows(text) {
  const windows = [];
  let start = 0;
  let units = 0;
  while (start < text.length) {
    let end = Math.min(start + excerptLimit, text.length);
    if (!safeBoundary(text, end)) end--;
    units += end - start;
    if (end <= start || windows.length >= windowLimits.count || units > windowLimits.summedUnits) return null;
    windows.push(Object.freeze({ start, end }));
    if (end === text.length) break;
    const next = end - 2;
    const safeNext = safeBoundary(text, next) ? next : next - 1;
    if (safeNext <= start) return null;
    start = safeNext;
  }
  return Object.freeze(windows);
}

function technicalLines() {
  let fence = null;
  return line => {
    const marker = /^ {0,3}(\x60{3,}|~{3,})(.*)$/u.exec(line);
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = null;
      return true;
    }
    if (marker) { fence = marker[1]; return true; }
    return /^\s*(?:#!|\/\*|\/\/|diff\s|index [\da-f]+\.\.|@@|(?:export |async )?(?:const|let|var|def|class|function|interface|namespace|import|package)\s+|(?:SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|WITH)\b|(?:git|npm|npx|pnpm|python|node|curl|sudo|cd|chmod)\s+|(?:FROM|RUN|ENTRYPOINT|CMD)\s+)/u.test(line) ||
      (/^\s*select\s/iu.test(line) && /\bfrom\b/iu.test(line)) || /^\s*(?:insert\s+into|delete\s+from)\b/iu.test(line) ||
      /[\dA-Za-z][ \u00a0]+(?:[+*/%&-]|<=|>=|!=)[ \u00a0]+[\dA-Za-z]/u.test(line);
  };
}

const refusal = reason => Object.freeze({ ok: false, reason });

export function createWholeCleanup(session, alignmentFor = revision => revision.alignment) {
  let inspection = null;
  let transaction = null;

  function discard() { inspection = transaction = null; }

  function active(view) {
    return !!inspection && inspection.view === view && session.current() === view.revision;
  }

  function permits(edit) {
    const { view, coverage } = inspection;
    return coverage.covers(edit.start - 1, edit.end + 1) &&
      (view.revision.capture.html === null || !!view.alignment && !!mappedContext(view.alignment, edit));
  }

  function verified(candidate) {
    if (!candidate || candidate !== transaction || !active(candidate.view) ||
        candidate.authority.view !== candidate.view || candidate.authority.operation !== cleanupScope ||
        !candidate.plan.edits.every(permits)) return refusal('stale-or-foreign-plan');
    return validatePlan(inspection.document, candidate.plan);
  }

  return {
    discard,
    cancelPlan() { transaction = null; },
    inspect(revision) {
      discard();
      if (!revision || session.current() !== revision || revision.capture.plain === null) return null;
      const { plain, html } = revision.capture;
      const candidateAlignment = alignmentFor(revision);
      const alignment = candidateAlignment?.status === 'aligned' ? candidateAlignment : null;
      const protectedSpans = protection(plain, alignment, technicalLines());
      const eligibleCapture = plain.length > 0 && plain.isWellFormed() && (html === null || alignment !== null);
      const captureBound = plain.length + (html?.length ?? 0) <= captureLimit;
      const windows = eligibleCapture && captureBound ? cleanupWindows(plain) : null;
      const coverage = indexWindows(windows ?? []);
      const blocked = !captureBound || (eligibleCapture && (!windows || coverage.units !== plain.length ||
        (windows.length + protectedSpans.length > maxContextSpans)));
      const document = createRevision(plain, { profile: eligibleCapture && !blocked ? 'prose' : 'inspect-only',
        protectedSpans, eligibleProse: !blocked && windows ? coverage.union : [] });
      const result = scan(document);
      const ids = [];
      const view = Object.freeze({ revision, alignment, result, blocked,
        get eligibleCount() { return ids.length; } });
      inspection = { view, document, coverage, ids, issued: false };
      if (!blocked && result.status === 'complete') {
        for (const finding of result.findings) {
          if (finding.operation && finding.review === 'eligible' && permits(finding)) ids.push(finding.id);
        }
      }
      Object.freeze(ids);
      return view;
    },
    authorizeWhole(view) {
      if (!active(view) || inspection.issued || !view.eligibleCount) return refusal('unavailable');
      inspection.issued = true;
      const authority = Object.freeze({ view, operation: cleanupScope });
      const proposed = plan(inspection.document, view.result, inspection.ids);
      if (!proposed.ok) return proposed;
      transaction = Object.freeze({ authority, view, plan: proposed.value });
      return Object.freeze({ ok: true, value: transaction });
    },
    current(candidate) { return verified(candidate).ok; },
    apply(candidate) {
      const checked = verified(candidate);
      return checked.ok ? apply(inspection.document, checked.value) : checked;
    },
  };
}

export function exactCleanedText(original, result, edits) {
  if (original.length !== result.length) return false;
  let consumed = 0;
  for (const edit of edits) {
    const { start, end } = edit;
    if (start < consumed || end !== start + 1 || original.charCodeAt(start) !== 0x00a0 || result.charCodeAt(start) !== 0x0020 ||
        original.slice(consumed, start) !== result.slice(consumed, start)) return false;
    consumed = end;
  }
  return original.slice(consumed) === result.slice(consumed);
}
