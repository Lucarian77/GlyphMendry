import { limits, styleCountLimit, styleValue } from '../prototype/phase-2b/policy.mjs';
import { validateWorkerResponse } from './rich-policy/response.mjs';
import { serialize } from '../prototype/phase-2b/serialize.mjs';
import { clipboardFragment, project } from '../prototype/phase-2c/alignment.mjs';
import { verifyReparse } from './rich-policy/transform.mjs';
import { extendedProperty } from './rich-policy/styles.mjs';
import { flatListCrlfProfile, flatListProfile, paragraphProfile, projectRich } from './rich-policy/projection.mjs';

const aliases = ['&nbsp;', '&#160;', '&#xa0;', '&#xA0;'];
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const lossless = admission => admission?.status === 'admitted' && admission.exportHtml !== null &&
  admission.exportWithheld === null && admission.discardedTextUnits === 0 && Object.keys(admission.issues).length === 0;

function matchOutside(source, offset, exact) {
  if (source.startsWith(exact, offset)) return offset + exact.length;
  for (const character of exact) {
    if (source.startsWith(character, offset)) offset += character.length;
    else {
      const alias = character === '\u00a0' && aliases.find(value => source.startsWith(value, offset));
      if (!alias) return -1;
      offset += alias.length;
    }
  }
  return offset;
}

function canonicalDeclarations(raw) {
  if (!raw.length || raw.length > limits.attributeUnits || /[&'"\\(){}]|\/\*/u.test(raw)) return null;
  const declarations = raw.split(';');
  const terminal = declarations.length > 1 && /^[\t\n\r ]*$/.test(declarations.at(-1));
  if (terminal) declarations.pop();
  if (declarations.length > styleCountLimit) return null;
  const ordered = [];
  const properties = new Set();
  for (const [index, clause] of declarations.entries()) {
    const match = /^([\t\n\r ]*)([a-z-]+)[\t\n\r ]*:[\t\n\r ]*([^:]*?)([\t\n\r ]*)$/u.exec(clause);
    if (!match) return null;
    const [, leading, property, value, trailing] = match;
    if ((leading && index === 0) || (trailing && index === declarations.length - 1 && !terminal) ||
        properties.has(property) || styleValue(property, value) !== value) return null;
    properties.add(property);
    ordered.push(`${property}: ${value}`);
  }
  return ordered.join('; ');
}

function equivalentExtendedDeclarations(raw, canonical) {
  // The expected values come from the validated typed model's escaped serialization.
  // Match each value byte for byte, including quotes, entities, RGB punctuation and priority.
  const declarations = canonical.split('; ').map(clause => {
    const colon = clause.indexOf(': ');
    return [clause.slice(0, colon), clause.slice(colon + 2)];
  });
  if (!declarations.some(([property]) => extendedProperty(property))) return false;
  const skipSpace = (offset) => {
    while (offset < raw.length && /[\t\n\r ]/.test(raw[offset])) offset++;
    return offset;
  };
  let offset = 0;
  for (const [index, [property, value]] of declarations.entries()) {
    if (!raw.startsWith(property, offset)) return false;
    offset = skipSpace(offset + property.length);
    if (raw[offset] !== ':') return false;
    offset = skipSpace(offset + 1);
    if (!raw.startsWith(value, offset)) return false;
    offset += value.length;
    if (index === declarations.length - 1 && offset === raw.length) return true;
    offset = skipSpace(offset);
    if (raw[offset] !== ';') return false;
    offset = skipSpace(offset + 1);
  }
  return offset === raw.length;
}

function equivalentStyleSource(raw, canonical) {
  let originalAt = 0;
  let canonicalAt = 0;
  let changed = false;
  // The trusted serializer escapes '<' and quotes in text and attribute data.
  // Here each match consumes an actual complete start tag and all of its attributes.
  for (const tag of canonical.matchAll(/<[a-z][a-z0-9]*(?: [a-z0-9-]+="[^"]*")*>/g)) {
    const style = / style="([^"]*)">$/.exec(tag[0]);
    if (!style) continue;
    const end = tag.index + tag[0].length - 2;
    const start = end - style[1].length;
    originalAt = matchOutside(raw, originalAt, canonical.slice(canonicalAt, start));
    if (originalAt < 0) return false;
    const close = raw.indexOf('"', originalAt);
    if (close < originalAt || close - originalAt > limits.attributeUnits) return false;
    const value = raw.slice(originalAt, close);
    if (value !== style[1]) {
      if (canonicalDeclarations(value) !== style[1] && !equivalentExtendedDeclarations(value, style[1])) return false;
      changed = true;
    }
    originalAt = close;
    canonicalAt = end;
  }
  return changed && matchOutside(raw, originalAt, canonical.slice(canonicalAt)) === raw.length;
}

function validListStructure(nodes, parent = '') {
  const list = parent === 'ul' || parent === 'ol';
  if (list && !nodes.length) return false;
  return nodes.every(node => {
    if (list !== (node.tag === 'li')) return false;
    return !node.tag || validListStructure(node.children, node.tag);
  });
}

export function createRichAlignment() {
  const cache = new WeakMap();
  return revision => {
    const strict = revision.alignment;
    if (cache.has(revision)) return cache.get(revision);
    const { admission, capture } = revision;
    let alignment = strict;
    if (strict?.reason === 'unverified-source-equivalence' && lossless(admission) && validateWorkerResponse(admission)) {
      const fragment = clipboardFragment(capture.html);
      if (equivalentStyleSource(fragment, admission.exportHtml)) {
        alignment = Object.freeze({ ...project(admission.nodes, capture.plain),
          clipboardWrapperRemoved: fragment !== capture.html, sourceEquivalence: 'css-separators' });
      }
    }
    if (alignment?.reason === 'flavor-mismatch' && lossless(admission) && validListStructure(admission.nodes)) {
      let alternate = projectRich(admission.nodes, capture.plain, paragraphProfile);
      if (alternate.status !== 'aligned') {
        const profile = capture.plain.includes('\r') ? flatListCrlfProfile : flatListProfile;
        alternate = projectRich(admission.nodes, capture.plain, profile);
      }
      if (alternate.status === 'aligned') alignment = Object.freeze({
        ...alternate, clipboardWrapperRemoved: clipboardFragment(capture.html) !== capture.html,
        ...(alignment.sourceEquivalence && { sourceEquivalence: alignment.sourceEquivalence }),
      });
    }
    if (alignment?.status === 'aligned' && !validListStructure(admission.nodes)) {
      alignment = Object.freeze({ status: 'inspection-only', reason: 'unsupported-list-structure' });
    }
    cache.set(revision, alignment);
    return alignment;
  };
}

export function unchangedRichDraft(view) {
  if (!view || view.result.status !== 'complete' || view.blocked || view.alignment?.status !== 'aligned') return null;
  const { admission, capture } = view.revision;
  if (!capture.plain || !capture.html || !lossless(admission) || !validateWorkerResponse(admission)) return null;
  const html = serialize(admission.nodes);
  if (html !== admission.exportHtml) return null;
  return Object.freeze({ plain: capture.plain, html, nodes: admission.nodes });
}

export function verifyRichOutput(draft, alignment, response) {
  if (alignment?.status !== 'aligned' || !verifyReparse(draft, response)) return false;
  const projection = projectRich(response.nodes, draft.plain, alignment.profile);
  return projection.status === 'aligned' && same(projection.segments, alignment.segments);
}
