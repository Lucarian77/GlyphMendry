import { alignmentLimits, project, scalarBoundary } from '../../prototype/phase-2c/alignment.mjs';

export const paragraphProfile = 'paragraph-gaps-crlf-v1';
export const flatListProfile = 'flat-ul-hyphen-lf-v1';
export const flatListCrlfProfile = 'flat-ul-hyphen-crlf-v1';
const flatLineEndings = new Map([[flatListProfile, '\n'], [flatListCrlfProfile, '\r\n']]);
const separator = '\r\n\r\n';
const afterParagraph = new Set(['p', 'ul', 'ol']);
const inlineTags = new Set(['span', 'b', 'strong', 'i', 'em', 's', 'u', 'small', 'mark', 'sub', 'sup', 'q', 'cite', 'a']);
const flatInlineTags = new Set([...inlineTags, 'code', 'kbd']);
const ordinarySpacing = node => !node.styles.some(([property, value]) => property === 'white-space' && value !== 'normal');
const list = tag => tag === 'ul' || tag === 'ol';
const refused = reason => Object.freeze({ status: 'inspection-only', reason });

function textContent(children) {
  let hasText = false;
  for (const child of children) {
    if (Object.hasOwn(child, 'text')) {
      if (child.text.length) hasText = true;
    } else {
      if (!inlineTags.has(child.tag) || !ordinarySpacing(child) || !textContent(child.children)) return false;
      hasText = true;
    }
  }
  return hasText;
}

function listContent(node) {
  return ordinarySpacing(node) && node.children.length !== 0 && node.children.every(item => {
    if (item.tag !== 'li' || !ordinarySpacing(item)) return false;
    const nestedAt = item.children.findIndex(child => list(child.tag));
    if (nestedAt === -1) return textContent(item.children);
    return textContent(item.children.slice(0, nestedAt)) &&
      item.children.slice(nestedAt).every(child => list(child.tag) && listContent(child));
  });
}

function compatibleRoot(node) {
  if (list(node.tag)) return listContent(node);
  const heading = node.tag === 'h2' || (node.tag === 'div' &&
    node.attrs.some(([name, value]) => name === 'role' && value === 'heading'));
  return (heading || node.tag === 'p') && ordinarySpacing(node) && textContent(node.children);
}

function flatTextUnits(node) {
  if (!ordinarySpacing(node)) return -1;
  let units = 0;
  for (const child of node.children) {
    if (Object.hasOwn(child, 'text')) units += child.text.length;
    else {
      if (!flatInlineTags.has(child.tag)) return -1;
      const length = flatTextUnits(child);
      if (length <= 0) return -1;
      units += length;
    }
  }
  return units;
}

function projectFlatList(nodes, plain, profile, lineEnding) {
  const roots = ['h3', 'p', 'p', 'ul', 'p'];
  if (nodes.length !== roots.length || nodes.some((node, index) => node.tag !== roots[index]) ||
      !ordinarySpacing(nodes[3])) return refused('flavor-mismatch');
  if (lineEnding === '\n' ? plain.includes('\r') : /\r(?!\n)|(?<!\r)\n/u.test(plain)) {
    return refused('flavor-mismatch');
  }
  const items = nodes[3].children;
  if (!items.length || items.some(item => item.tag !== 'li')) return refused('flavor-mismatch');

  const segments = [];
  let offset = 0;
  let limitReached = false;
  const boundary = end => scalarBoundary(plain, end) && !(plain[end - 1] === '\r' && plain[end] === '\n');
  function structural(text, kind) {
    const end = offset + text.length;
    if (!plain.startsWith(text, offset) || !boundary(end)) return false;
    if (segments.length === alignmentLimits.segments) {
      limitReached = true;
      return false;
    }
    segments.push(Object.freeze({ kind, start: offset, end, path: null, protected: true }));
    offset = end;
    return true;
  }

  function part(node, textNodeParent, rootPath) {
    const units = flatTextUnits(textNodeParent);
    const end = offset + units;
    if (units <= 0 || end > plain.length || !boundary(end)) return false;
    const projected = project([node], plain.slice(offset, end));
    if (projected.status !== 'aligned') return false;
    if (segments.length + projected.segments.length > alignmentLimits.segments) {
      limitReached = true;
      return false;
    }
    for (const segment of projected.segments) {
      const path = segment.path && Object.freeze([...rootPath, ...segment.path.slice(rootPath.length)]);
      segments.push(Object.freeze({ ...segment, start: segment.start + offset, end: segment.end + offset, path }));
    }
    offset = end;
    return true;
  }

  const block = index => part(nodes[index], nodes[index], [index]);
  const line = () => structural(lineEnding, 'block');
  const mismatch = () => refused(limitReached ? 'projection-limit' : 'flavor-mismatch');
  if (!block(0) || !line() || !block(1) || !structural(lineEnding.repeat(2), 'paragraph-gap') || !block(2)) return mismatch();
  for (const [index, item] of items.entries()) {
    // Match a literal item in its original UL context. Only its plain prefix is generated.
    if (!line() || !structural('- ', 'generated-prefix') ||
        !part({ ...nodes[3], children: [item] }, item, [3, index])) return mismatch();
  }
  if (!line() || !block(4) || offset !== plain.length) return mismatch();
  return Object.freeze({ status: 'aligned', profile, segments: Object.freeze(segments) });
}

export function projectRich(nodes, plain, profile) {
  if (profile === undefined) return project(nodes, plain);
  const lineEnding = flatLineEndings.get(profile);
  if (profile !== paragraphProfile && lineEnding === undefined) return refused('unknown-projection-profile');
  if (typeof plain !== 'string' || !plain.isWellFormed()) return refused('invalid-plain-flavor');
  if (plain.length > alignmentLimits.units) return refused('projection-limit');
  if (lineEnding !== undefined) return projectFlatList(nodes, plain, profile, lineEnding);
  // Only test the alternate grammar when its full separator is present and
  // every newline fits the directly observed Windows clipboard representation.
  if (!plain.includes(separator) || /\r(?!\n)|(?<!\r)\n/u.test(plain) || !nodes.every(compatibleRoot)) {
    return refused('flavor-mismatch');
  }
  const cuts = [];
  for (let i = 1; i < nodes.length; i++) {
    if (nodes[i - 1].tag === 'p' && afterParagraph.has(nodes[i].tag)) cuts.push(i);
  }
  if (!cuts.length) return refused('flavor-mismatch');
  cuts.push(nodes.length);
  const segments = [];
  let nodeStart = 0;
  let offset = 0;
  for (const nodeEnd of cuts) {
    const last = nodeEnd === nodes.length;
    const end = last ? plain.length : plain.indexOf(separator, offset);
    if (end <= offset) return refused('flavor-mismatch');
    const part = project(nodes.slice(nodeStart, nodeEnd), plain.slice(offset, end));
    if (part.status !== 'aligned') return part;
    if (segments.length + part.segments.length + Number(!last) > alignmentLimits.segments) {
      return refused('projection-limit');
    }
    for (const segment of part.segments) {
      const path = segment.path && Object.freeze([segment.path[0] + nodeStart, ...segment.path.slice(1)]);
      segments.push(Object.freeze({ ...segment, start: segment.start + offset, end: segment.end + offset, path }));
    }
    if (!last) segments.push(Object.freeze({
      kind: 'paragraph-gap', start: end, end: end + separator.length, path: null, protected: true,
    }));
    offset = end + separator.length;
    nodeStart = nodeEnd;
  }
  return Object.freeze({ status: 'aligned', profile, segments: Object.freeze(segments) });
}
