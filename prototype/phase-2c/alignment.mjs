import { limits } from '../phase-2b/policy.mjs';

const blocks = new Set([
  'div', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'ol', 'ul', 'li',
  'dl', 'dt', 'dd', 'table', 'caption', 'thead', 'tbody', 'tfoot', 'tr',
]);
const cells = new Set(['th', 'td']);
const protectedTags = new Set(['a', 'blockquote', 'q', 'cite', 'code', 'kbd', 'pre', 'sup', 'sub']);
const protectedAttrs = new Set(['role', 'cite', 'href', 'dir', 'data-citation', 'data-attribution', 'data-disclosure', 'data-provenance']);
const whitespace = new Set(['normal', 'pre', 'pre-wrap']);
export const alignmentLimits = Object.freeze({ segments: limits.nodes * 2, units: limits.textUnits + limits.nodes * 2 });

function refusal(reason) {
  return Object.freeze({ status: 'inspection-only', reason });
}

export function clipboardFragment(html) {
  // Chromium native HTML clipboard framing can add this fixed record envelope and
  // an attribute-free document shell. Neither can account for a markup difference.
  const opening = /^(?:<html>\r?\n<body>\r?\n<!--StartFragment-->|<!--StartFragment-->)/;
  const closing = /<!--EndFragment-->(?:\r?\n<\/body>\r?\n<\/html>)?$/;
  const start = opening.exec(html);
  const end = closing.exec(html);
  if (start && end && start[0].length <= end.index) {
    const shell = start[0].startsWith('<html>');
    if (shell === end[0].includes('</html>')) html = html.slice(start[0].length, end.index);
  }
  const document = /^<html><head><\/head><body>([\s\S]*)<\/body><\/html>$/.exec(html);
  if (document) html = document[1];
  return html;
}

export function scalarBoundary(text, offset) {
  return Number.isSafeInteger(offset) && offset >= 0 && offset <= text.length &&
    !(/[\ud800-\udbff]/.test(text.charAt(offset - 1)) && /[\udc00-\udfff]/.test(text.charAt(offset)));
}

export function project(nodes, plain) {
  if (typeof plain !== 'string' || !plain.isWellFormed()) return refusal('invalid-plain-flavor');
  if (plain.length > alignmentLimits.units) return refusal('projection-limit');
  const segments = [];
  let offset = 0;
  let pending = false;
  let lineStart = true;
  let trailingSpace = false;
  let lastMode = null;
  let lastEndedWhitespace = false;
  let failed = null;

  function emit(text, kind, path = null, protectedText = true) {
    if (failed || !text.length) return;
    if (segments.length >= alignmentLimits.segments || offset + text.length > alignmentLimits.units) {
      failed = 'projection-limit';
      return;
    }
    const start = offset;
    if (!plain.startsWith(text, start)) {
      failed = 'flavor-mismatch';
      return;
    }
    offset += text.length;
    if (!scalarBoundary(plain, start) || !scalarBoundary(plain, offset)) {
      failed = 'scalar-boundary';
      return;
    }
    segments.push(Object.freeze({ kind, start, end: offset, path: path && Object.freeze(path), protected: protectedText }));
  }

  function separator(kind, value = '\n') {
    if (trailingSpace) failed = 'collapsible-whitespace';
    pending = false;
    lineStart = true;
    trailingSpace = false;
    lastMode = null;
    const separatorText = value === '\n' && plain.startsWith('\r\n', offset) ? '\r\n' : value;
    emit(separatorText, kind);
  }

  function writeText(text, mode, path, protectedText) {
    if (!text) return;
    if (pending) separator('block');
    if (lastMode !== null && lastMode !== mode && (lastEndedWhitespace || /^[ \t\n\r\f]/.test(text))) {
      failed = 'mixed-whitespace-boundary';
      return;
    }
    if (mode === 'normal') {
      if (/[\t\n\r\f]| {2}/.test(text) || (text.startsWith(' ') && (lineStart || trailingSpace))) {
        failed = 'collapsible-whitespace';
        return;
      }
      trailingSpace = text.endsWith(' ');
    } else {
      trailingSpace = false;
    }
    emit(text, 'text', path, protectedText || mode !== 'normal');
    lineStart = text.endsWith('\n');
    lastMode = mode;
    lastEndedWhitespace = /[ \t\n\r\f]$/.test(text);
  }

  function visit(children, parent, mode, inheritedProtection) {
    let previousCell = false;
    for (let i = 0; i < children.length && !failed; i++) {
      const node = children[i];
      const path = [...parent, i];
      if (Object.hasOwn(node, 'text')) {
        writeText(node.text, mode, path, inheritedProtection);
        continue;
      }
      const { tag, attrs, styles } = node;
      const space = styles.find(([name]) => name === 'white-space')?.[1] ?? (tag === 'pre' ? 'pre' : mode);
      if (!whitespace.has(space) || (tag === 'hr' && node.children.length)) {
        failed = 'unsupported-whitespace';
        return;
      }
      if (tag === 'br') {
        if (pending) separator('block');
        separator('line-break');
        continue;
      }
      if (tag === 'hr') {
        if (offset > 0) pending = true;
        continue;
      }
      if (cells.has(tag)) {
        if (previousCell) separator('table-cell', '\t');
        previousCell = true;
      }
      const boundary = blocks.has(tag);
      if (boundary && offset > 0) pending = true;
      const protectedText = inheritedProtection || protectedTags.has(tag) || attrs.some(([key]) => protectedAttrs.has(key));
      visit(node.children, path, space, protectedText);
      if (boundary && offset > 0) pending = true;
    }
  }

  visit(nodes, [], 'normal', false);
  if (!failed && trailingSpace) failed = 'collapsible-whitespace';
  if (failed || offset !== plain.length) return refusal(failed ?? 'flavor-mismatch');
  return Object.freeze({ status: 'aligned', segments: Object.freeze(segments) });
}

export function align(capture, response) {
  if (capture.plain === null || capture.plain.length === 0 || !capture.plain.isWellFormed()) return refusal('invalid-plain-flavor');
  if (!capture.html || response?.status !== 'admitted') return refusal('html-not-admitted');
  if (response.exportWithheld || response.discardedTextUnits ||
      Object.keys(response.issues).some(key => key !== 'html-line-ending-normalization')) return refusal('admission-loss');
  const fragment = clipboardFragment(capture.html);
  if (fragment.replace(/&(?:nbsp|#160|#x[aA]0);/g, '\u00a0') !== response.exportHtml) return refusal('unverified-source-equivalence');
  return Object.freeze({ ...project(response.nodes, capture.plain), clipboardWrapperRemoved: fragment !== capture.html });
}
