export const limits = Object.freeze({
  htmlBytes: 2 * 1024 * 1024,
  nodes: 4_000,
  depth: 48,
  attributesPerElement: 24,
  attributes: 12_000,
  attributeUnits: 2_048,
  textUnits: 256 * 1024,
  outputUnits: 2 * 1024 * 1024,
  operations: 40_000,
  parseErrors: 64,
  deadlineMs: 2_000,
});

export class Refusal extends Error {
  constructor(reason) {
    super(reason);
    this.reason = reason;
  }
}

export const htmlNamespace = 'http://www.w3.org/1999/xhtml';
export const elements = Object.freeze([
  'div', 'span', 'p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'b', 'strong', 'i', 'em', 's', 'u', 'small', 'mark', 'sub', 'sup',
  'blockquote', 'q', 'cite', 'pre', 'code', 'kbd', 'a',
  'ol', 'ul', 'li', 'dl', 'dt', 'dd',
  'table', 'caption', 'colgroup', 'col', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
]);
export const voidElements = new Set(['br', 'hr', 'col']);
const allowedElements = new Set(elements);
const discardSubtree = new Set([
  'script', 'style', 'template', 'iframe', 'object', 'embed', 'audio', 'video',
  'canvas', 'noscript', 'select', 'textarea', 'input', 'img', 'picture', 'source',
]);
const metadata = new Set(['data-citation', 'data-disclosure', 'data-provenance', 'data-attribution']);
const noteRoles = ['doc-noteref', 'doc-endnote', 'doc-footnote'];
const structuralReference = new Set([
  'id', 'name', 'href', 'cite', 'headers', 'for', 'aria-controls', 'aria-describedby',
  'aria-details', 'aria-errormessage', 'aria-flowto', 'aria-labelledby', 'aria-owns',
]);
export const attributes = Object.freeze([
  'dir', 'lang', 'title', 'role', 'href', 'cite', 'start', 'value',
  'colspan', 'rowspan', 'span', 'scope', 'style', ...metadata,
]);

export function htmlInputRefusal(value) {
  if (typeof value !== 'string') return 'invalid-input';
  if (value.length > limits.htmlBytes) return 'html-byte-limit';
  if (!value.isWellFormed()) return 'malformed-utf16';
  if (new TextEncoder().encode(value).byteLength > limits.htmlBytes) return 'html-byte-limit';
  return null;
}

const number = (value, lower, upper) => /^-?\d{1,4}$/.test(value) && Number(value) >= lower && Number(value) <= upper
  ? String(Number(value)) : null;
const oneOf = (...values) => value => values.includes(value.toLowerCase()) ? value.toLowerCase() : null;

function size(value) {
  const keyword = oneOf('xx-small', 'x-small', 'small', 'medium', 'large', 'x-large', 'xx-large')(value);
  if (keyword) return keyword;
  const match = /^(\d{1,3}(?:\.\d{1,3})?)(px|pt|em|rem|%)$/i.exec(value);
  if (!match) return null;
  const unit = match[2].toLowerCase();
  const magnitude = Number(match[1]);
  const max = { px: 256, pt: 192, em: 8, rem: 8, '%': 400 }[unit];
  return magnitude > 0 && magnitude <= max ? `${magnitude}${unit}` : null;
}

function family(value) {
  const parts = value.split(',').map(part => part.trim());
  if (parts.length > 5) return null;
  const result = [];
  for (const part of parts) {
    const quoted = /^(["'])(.*?)\1$/.exec(part);
    const name = quoted ? quoted[2] : part;
    if (!/^[\p{L}\p{N}][\p{L}\p{N} -]{0,59}$/u.test(name)) return null;
    result.push(quoted ? `"${name}"` : name);
  }
  return result.join(', ');
}

function color(value) {
  const text = value.toLowerCase();
  const named = oneOf('transparent', 'black', 'white', 'red', 'blue', 'green', 'yellow', 'orange',
    'purple', 'navy', 'teal', 'silver', 'gray', 'maroon', 'olive', 'lime', 'aqua', 'fuchsia', 'rebeccapurple')(text);
  if (named || /^#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})$/.test(text)) return text;
  const rgb = /^(rgb|rgba)\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(0(?:\.\d{1,3})?|1(?:\.0{1,3})?|\.\d{1,3}))?\s*\)$/.exec(text);
  if (!rgb || (rgb[1] === 'rgba') !== Boolean(rgb[5])) return null;
  const channels = rgb.slice(2, 5).map(Number);
  if (channels.some(channel => channel > 255)) return null;
  if (rgb[5]) channels.push(Number(rgb[5]));
  return `${rgb[1]}(${channels.join(', ')})`;
}

function decoration(value) {
  const tokens = value.toLowerCase().split(/\s+/);
  const order = ['underline', 'overline', 'line-through'];
  if (tokens.length === 1 && tokens[0] === 'none') return 'none';
  if (tokens.some(token => !order.includes(token)) || new Set(tokens).size !== tokens.length) return null;
  return order.filter(token => tokens.includes(token)).join(' ');
}

const styleGrammar = new Map([
  ['font-family', family], ['font-size', size], ['color', color], ['background-color', color],
  ['font-weight', oneOf('normal', 'bold', '100', '200', '300', '400', '500', '600', '700', '800', '900')],
  ['font-style', oneOf('normal', 'italic', 'oblique')],
  ['text-decoration-line', decoration], ['text-align', oneOf('left', 'right', 'center', 'justify', 'start', 'end')],
  ['vertical-align', oneOf('baseline', 'sub', 'super', 'top', 'middle', 'bottom')],
  ['white-space', oneOf('normal', 'pre', 'pre-wrap', 'pre-line')],
]);

export const styleCountLimit = styleGrammar.size;

export function styleValue(property, input) {
  const rule = styleGrammar.get(property);
  return rule && !/[\\\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(input) ? rule(input) : null;
}

export function styleValues(source, note) {
  const styles = [];
  const seen = new Set();
  for (const clause of source.split(';')) {
    const text = clause.trim();
    if (!text) continue;
    const colon = text.indexOf(':');
    const key = text.slice(0, Math.max(0, colon)).trim().toLowerCase();
    const property = key === 'text-decoration' ? 'text-decoration-line' : key;
    const raw = text.slice(colon + 1).trim();
    const value = seen.has(property) ? null : styleValue(property, raw);
    if (value == null) note('style-declaration');
    else {
      styles.push([property, value]);
      seen.add(property);
    }
  }
  return styles;
}

export function safeDestination(value) {
  // Reject protocol whitespace, credentials, encoded bytes and alternate separators.
  if (!/^https?:\/\/[A-Za-z0-9.-]+(?::\d{1,5})?(?:[/?#][!-~]*)?$/.test(value) || /[%\\<>"'`]/.test(value)) return null;
  try {
    const uri = new URL(value);
    const host = /^https?:\/\/([A-Za-z0-9.-]+)/.exec(value)[1].toLowerCase();
    if (uri.hostname !== host || uri.username || uri.password || !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(host)) return null;
    return uri.href.includes('%') ? null : uri.href;
  } catch {
    return null;
  }
}

export function protectedMarker({ name, value }) {
  const key = name.toLowerCase();
  return metadata.has(key) || key === 'cite' || /(?:provenance|citation|disclosure|attribution|authorship)/i.test(key) ||
    (key === 'role' && value.toLowerCase().split(/\s+/).some(role => noteRoles.includes(role))) ||
    (['id', 'name', 'property', 'role'].includes(key) &&
      /(?:prov[ea]nance|cite|citation|disclosure|attribution|authorship|generator|dcterms|doc-note|^fn\d)/i.test(value));
}

export function protectedNode(node) {
  const tag = node.tagName?.toLowerCase();
  return tag === 'cite' || Boolean(node.attrs?.some(attr =>
    protectedMarker(attr) || (tag === 'meta' && ['name', 'property', 'itemprop'].includes(attr.name.toLowerCase()) &&
      /author|source/i.test(attr.value))));
}

export function protectedAttributeLoss(attr, protectedContext) {
  return protectedMarker(attr) || (protectedContext && structuralReference.has(attr.name.toLowerCase()));
}

export function attributeValue(tag, name, value) {
  if (/[\u0000-\u001f\u007f-\u009f]/.test(value)) return null;
  if (name === 'title' || metadata.has(name)) return value;
  if (name === 'dir') return oneOf('ltr', 'rtl', 'auto')(value);
  if (name === 'lang') return /^[A-Za-z]{1,8}(?:-[A-Za-z0-9]{1,8}){0,8}$/.test(value) ? value : null;
  if (name === 'role') return oneOf(...noteRoles)(value);
  if ((name === 'href' && tag === 'a') || (name === 'cite' && ['q', 'blockquote'].includes(tag))) return safeDestination(value);
  if ((name === 'start' && tag === 'ol') || (name === 'value' && tag === 'li')) return number(value, -999, 999);
  if ((tag === 'td' || tag === 'th') && (name === 'colspan' || name === 'rowspan')) return number(value, 1, 16);
  if ((tag === 'col' || tag === 'colgroup') && name === 'span') return number(value, 1, 16);
  if (name === 'scope' && tag === 'th') return oneOf('row', 'col', 'rowgroup', 'colgroup')(value);
  return null;
}

export function elementPolicy(node, note, withhold, protectedContext) {
  const tag = node.tagName;
  const raw = node.attrs ?? [];
  if (node.namespaceURI !== htmlNamespace || discardSubtree.has(tag)) {
    note('discarded-subtree');
    if (raw.some(attr => ['alt', 'value', 'placeholder'].includes(attr.name) && attr.value)) note('discarded-attribute-text');
    return { action: 'discard' };
  }
  if (!allowedElements.has(tag)) {
    if (protectedNode(node) || raw.some(attr => protectedAttributeLoss(attr, protectedContext))) withhold();
    note('unwrapped-element');
    return { action: 'unwrap' };
  }
  const attrs = [];
  const styles = [];
  for (const attr of raw) {
    if (!attr.namespace && attr.name === 'style') {
      styles.push(...styleValues(attr.value, note));
      continue;
    }
    const value = attr.namespace ? null : attributeValue(tag, attr.name, attr.value);
    if (value === null) {
      if (protectedAttributeLoss(attr, protectedContext)) withhold();
      note(['href', 'cite', 'src', 'srcset', 'action', 'background', 'poster'].includes(attr.name) ? 'url-attribute' : 'attribute');
    } else {
      attrs.push([attr.name, value]);
    }
  }
  return { action: 'keep', tag, attrs, styles };
}
