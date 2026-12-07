import { catalogue } from '../src/core/unicode/index.ts';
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
