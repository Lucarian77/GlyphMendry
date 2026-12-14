import { catalogue } from '../src/core/unicode/index.ts';
import { entryFor } from '../src/core/unicode/catalogue.ts';
import { scalarBoundary } from '../prototype/phase-2c/alignment.mjs';

export const excerptLimit = 4096;
export const pageSize = 50;
export const queryLimit = 80;
const byRule = new Map(catalogue.map(rule => [rule.id, rule]));
const hidden = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu;
const escapeUnit = value => '\\u' + value.charCodeAt(0).toString(16).padStart(4, '0');
export const readableText = text => text.replace(hidden,
  value => '[' + (value.length === 1 ? escapeUnit(value) : codePoint(value.codePointAt(0))) + ']');

function displayBoundary(text, offset) {
  return scalarBoundary(text, offset) && !(text[offset - 1] === '\r' && text[offset] === '\n');
}

export function validReviewBounds(text, start, end) {
  return displayBoundary(text, start) && displayBoundary(text, end) && start < end && end - start <= excerptLimit;
}

export function reviewRange(text, start, end, bound = excerptLimit) {
  if (!validReviewBounds(text, start, end) || end > bound) return null;
  return { start, end, displayed: readableText(text.slice(start, end)) };
}

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const catalogueLayoutOrFiller = /[\u115f\u1160\u1680\u2000-\u200a\u202f\u205f\u2800\u3000\u3164\uffa0]/u;
const diagnosticCharacters = new RegExp(
  String.raw`\r\n|[ \u00a0\u034f\p{Cc}\p{Cf}\p{Cs}\p{Variation_Selector}\p{Zl}\p{Zp}]|${catalogueLayoutOrFiller.source}`, 'gu');
const markerNames = new Map([
  ['\u200b', 'ZERO WIDTH SPACE'], ['\u200c', 'ZERO WIDTH NON-JOINER'], ['\u200d', 'ZERO WIDTH JOINER'],
  ['\u034f', 'COMBINING GRAPHEME JOINER'], ['\u2060', 'WORD JOINER'],
  ['\u200e', 'LEFT-TO-RIGHT MARK'], ['\u200f', 'RIGHT-TO-LEFT MARK'], ['\u202a', 'LEFT-TO-RIGHT EMBEDDING'],
  ['\u202b', 'RIGHT-TO-LEFT EMBEDDING'], ['\u202c', 'POP DIRECTIONAL FORMATTING'],
  ['\u202d', 'LEFT-TO-RIGHT OVERRIDE'], ['\u202e', 'RIGHT-TO-LEFT OVERRIDE'],
  ['\u2066', 'LEFT-TO-RIGHT ISOLATE'], ['\u2067', 'RIGHT-TO-LEFT ISOLATE'],
  ['\u2068', 'FIRST STRONG ISOLATE'], ['\u2069', 'POP DIRECTIONAL ISOLATE'],
]);

function diagnosticMarker(value) {
  switch (value) {
    case ' ': return '·';
    case '\u00a0': return '[NBSP]';
    case '\t': return '[TAB]';
    case '\r\n': return '[CRLF]\n';
    case '\n': return '[LF]\n';
    case '\r': return '[CR]\n';
    default: {
      const code = value.codePointAt(0);
      const point = codePoint(code);
      const name = catalogueLayoutOrFiller.test(value) || code === 0xfeff
        ? entryFor(code).officialName
        : markerNames.get(value) ?? (/\p{Variation_Selector}/u.test(value) ? 'VARIATION SELECTOR' : null);
      return name ? `[${name} ${point}]` : `[${point}]`;
    }
  }
}

const hangulFillers = /[\u115f\u1160\u3164\uffa0]/u;
const joiningScripts = [
  /^[\p{Script_Extensions=Arabic}\u200c\u200d]+$/u,
  /^[\p{Script_Extensions=Devanagari}\u200c\u200d]+$/u,
  /^[\p{Script_Extensions=Bengali}\u200c\u200d]+$/u,
];

function annotateSequence(text) {
  return text + Array.from(text.matchAll(diagnosticCharacters), ([value]) => diagnosticMarker(value)).join('');
}

function preservesRun(run) {
  if (/^\p{Script=Hangul}+$/u.test(run)) {
    return hangulFillers.test(run) && /[^\u115f\u1160\u3164\uffa0]/u.test(run);
  }
  if (/^[\u2800-\u28ff]+$/u.test(run)) return run.includes('\u2800') && /[\u2801-\u28ff]/u.test(run);
  // A joiner can shape letters in adjacent graphemes. Annotate only well-formed,
  // single-script runs with interior joiners and no other format controls.
  return /[\u200c\u200d]/u.test(run) && joiningScripts.some(script => script.test(run)) &&
    /^\p{L}\p{M}*(?:[\u200c\u200d]?\p{L}\p{M}*)*$/u.test(run);
}

function appendDiagnosticGraphemes(parts, text) {
  for (const { segment } of segmenter.segment(text)) {
    const emoji = /^[\p{Extended_Pictographic}\p{Emoji_Component}\ufe0e]+$/u.test(segment) && /\p{Emoji}/u.test(segment);
    const markedBase = /^[\p{L}\p{Zs}]\p{M}+$/u.test(segment);
    parts.push(emoji || markedBase ? annotateSequence(segment) : segment.replace(diagnosticCharacters, diagnosticMarker));
  }
}

export function visualizeText(text) {
  if (!/[\p{Emoji}\p{M}\u115f\u1160\u2800\u3164\uffa0\u200c\u200d]/u.test(text)) {
    return text.replace(diagnosticCharacters, diagnosticMarker);
  }
  const parts = [];
  let cursor = 0;
  for (const match of text.matchAll(/[\p{L}\p{M}\u200c\u200d]+|[\u2800-\u28ff]+/gu)) {
    const [run] = match;
    if (!preservesRun(run)) continue;
    appendDiagnosticGraphemes(parts, text.slice(cursor, match.index));
    parts.push(annotateSequence(run));
    cursor = match.index + run.length;
  }
  appendDiagnosticGraphemes(parts, text.slice(cursor));
  return parts.join('');
}

export function previewChanges(edits, end) {
  const limit = 128;
  return {
    visible: edits.slice(0, limit).filter(edit => edit.end <= end),
    limited: !!edits[limit] && edits[limit].end <= end,
  };
}

export function adjacentWindow(text, current = null, direction = 1) {
  if (!text.length || (direction < 0 ? !current?.start : current?.end === text.length)) return null;
  let start = !current ? 0 : direction < 0 ? Math.max(0, current.start - excerptLimit + 2) : Math.max(0, current.end - 2);
  if (!displayBoundary(text, start)) start--;
  let end = Math.min(text.length, start + excerptLimit);
  if (!displayBoundary(text, end)) end--;
  if (end < text.length && direction > 0) {
    const slice = text.slice(start, Math.min(text.length, end + 2));
    const minimum = Math.max(Math.floor(excerptLimit / 2), (current?.end ?? 0) - start + 1);
    const lineEnd = Math.max(slice.lastIndexOf('\n', end - start - 1), slice.lastIndexOf('\r', end - start - 1)) + 1;
    if (lineEnd >= minimum && displayBoundary(text, start + lineEnd)) end = start + lineEnd;
    else {
      const boundary = segmenter.segment(slice).containing(end - start)?.index;
      if (boundary >= minimum && displayBoundary(text, start + boundary)) end = start + boundary;
    }
  }
  return { start, end };
}

export function originalWindow(text, focus, size = excerptLimit, bound = text.length) {
  if (!displayBoundary(text, focus.start) || !displayBoundary(text, focus.end) ||
      focus.start >= focus.end || focus.end > bound || focus.end - focus.start > size) return null;
  let start = Math.max(0, Math.min(focus.start - Math.floor((size - (focus.end - focus.start)) / 2), bound - size));
  let end = Math.min(bound, start + size);
  if (!displayBoundary(text, start)) start++;
  if (!displayBoundary(text, end)) end--;
  return start <= focus.start && end >= focus.end ? { start, end } : null;
}

export function excerpt(text) {
  let end = Math.min(text.length, excerptLimit);
  if (!displayBoundary(text, end)) end--;
  if (end && end < text.length) {
    const probe = text.slice(0, end + 2);
    const last = segmenter.segment(probe).containing(end - 1);
    if (last.index + last.segment.length > end) end = last.index;
  }
  const visible = text.slice(0, end);
  return {
    end,
    readable: readableText(visible),
    diagnostic: JSON.stringify(visible).replace(hidden, value => Array.from({ length: value.length }, (_, index) => escapeUnit(value[index])).join('')),
  };
}

export function codePoint(value) {
  return 'U+' + value.toString(16).toUpperCase().padStart(4, '0');
}

export function character(finding) {
  const rule = byRule.get(finding.ruleId);
  return {
    point: codePoint(finding.value),
    name: finding.officialName ?? finding.nameAlias ?? (finding.kind === 'isolated-code-unit' ? 'Isolated UTF-16 code unit' : 'Unclassified character'),
    category: rule?.classification ?? 'Unclassified',
    reason: rule?.rationale ?? 'Inspection only. No catalogue explanation is available.',
  };
}

export function findingStatus({ finding, selectable }) {
  if (selectable) return 'eligible';
  return finding.review === 'protected-rule' || finding.review === 'protected-context' ? 'protected' : 'inspection';
}

export function findingDecision(item, scanStatus) {
  if (item.selectable) return 'Eligible · Replace with U+0020 SPACE';
  switch (item.finding.review) {
    case 'protected-rule': return 'Protected · This character can serve a legitimate purpose';
    case 'protected-context': return 'Protected · This location is inside a protected span';
    case 'profile': return 'Inspection only · The selected profile does not permit this correction';
    case 'outside-attested-prose': return 'Inspection only · No eligible attested prose at this location';
    case 'adjacency': return 'Inspection only · Requires an ASCII letter on each side';
    case 'eligible': return scanStatus === 'complete'
      ? item.witnessed === false ? 'Inspection only · No single confirmed range contains both neighbors'
        : 'Inspection only · Exact rich text-node context unavailable'
      : 'Inspection only · The scan is incomplete';
    default: return 'Inspection only · No correction in the catalogue';
  }
}

export function matchingIndices(findings, input, status) {
  const query = input.slice(0, queryLimit).trim().toLowerCase();
  if (!query && status === 'all') return null;
  const labels = new Map();
  const matches = [];
  const pointQuery = /^(?:u\+|0x)?([0-9a-f]{4,6})$/.exec(query);
  for (let index = 0; index < findings.length; index++) {
    const item = findings[index];
    if (status !== 'all' && findingStatus(item) !== status) continue;
    if (query) {
      const { finding } = item;
      let label = labels.get(finding.value);
      if (!label) {
        const data = character(finding);
        label = [data.point, data.name, finding.nameAlias, data.category, finding.generalCategory].join(' ').toLowerCase();
        labels.set(finding.value, label);
      }
      if (!(pointQuery && finding.value === Number.parseInt(pointQuery[1], 16)) && !label.includes(query)) continue;
    }
    matches.push(index);
  }
  return matches;
}

export function pageRange(total, requested) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(pages, Math.max(1, Number.isSafeInteger(requested) ? requested : 1));
  return { page, pages, start: (page - 1) * pageSize, end: Math.min(total, page * pageSize) };
}
