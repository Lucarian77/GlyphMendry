import {
  elementPolicy as historicalElementPolicy, limits, styleCountLimit as historicalCount,
  styleValue as historicalValue,
} from '../../prototype/phase-2b/policy.mjs';
import { semanticHeading } from './semantics.mjs';

export const policyIdentity = 'glyphmendry-professional-css-r2';

const exactValues = new Map([
  ['font-variant-ligatures', 'normal'], ['font-variant-caps', 'normal'],
  ['letter-spacing', 'normal'], ['word-spacing', '0px'], ['text-indent', '0px'],
  ['text-transform', 'none'], ['orphans', '2'], ['widows', '2'],
  ['text-decoration-color', 'initial'], ['text-decoration-style', 'initial'],
  ['text-decoration-thickness', 'initial'], ['-webkit-text-stroke-width', '0px'],
  ['float', 'none'], ['display', 'inline !important'],
]);

const margins = new Map([
  ['0px', new Set(['div', 'strong', 'span', 'em', 'li'])],
  ['24px 0px 12px', new Set(['div', 'h2'])],
  ['12px 0px 16px', new Set(['div', 'ul'])],
  ['0px 0px 12px', new Set(['li', 'p'])],
]);
const borderTags = new Set(['div', 'strong', 'ul', 'li', 'span', 'em']);

export const styleCountLimit = historicalCount + exactValues.size + 2;
export const extendedProperty = property => exactValues.has(property) || property === 'margin' || property === 'border-bottom';

export function styleValue(tag, property, raw) {
  if (property === 'margin') return margins.get(raw)?.has(tag) ? raw : null;
  if (property === 'border-bottom') return borderTags.has(tag) && raw === '0px rgb(22, 23, 26)' ? raw : null;
  if (!extendedProperty(property)) return historicalValue(property, raw);
  if ((property === 'float' || property === 'display') && tag !== 'span') return null;
  return exactValues.get(property) === raw ? raw : null;
}

export function cssParts(tag, property, value) {
  // The priority token is a single enumerated style representation, never a general suffix.
  return tag === 'span' && property === 'display' && value === 'inline !important'
    ? ['inline', 'important'] : [value, ''];
}

function selectStyles(source, note, tag) {
  const styles = [];
  const seen = new Set();
  let canonicalUnits = 0;
  for (const clause of source.split(';')) {
    const text = clause.trim();
    if (!text) continue;
    const colon = text.indexOf(':');
    const key = text.slice(0, Math.max(0, colon)).trim().toLowerCase();
    const property = key === 'text-decoration' ? 'text-decoration-line' : key;
    const value = seen.has(property) ? null : styleValue(tag, property, text.slice(colon + 1).trim());
    const units = value === null ? 0 : property.length + value.length + (styles.length ? 4 : 2);
    if (value === null || styles.length === styleCountLimit || canonicalUnits + units > limits.attributeUnits) {
      note('style-declaration');
      continue;
    }
    styles.push([property, value]);
    seen.add(property);
    canonicalUnits += units;
  }
  return styles;
}

export function elementPolicy(node, note, withhold, protectedContext) {
  const source = node.attrs?.find(attr => !attr.namespace && attr.name === 'style');
  const heading = semanticHeading(node);
  if (!source && !heading) return historicalElementPolicy(node, note, withhold, protectedContext);
  const shared = historicalElementPolicy({
    tagName: node.tagName, namespaceURI: node.namespaceURI,
    attrs: node.attrs.filter(attr => attr !== source &&
      !(heading && !attr.namespace && (attr.name === 'role' || attr.name === 'aria-level'))),
  }, note, withhold, protectedContext);
  if (shared.action !== 'keep') return shared;
  if (source) shared.styles = selectStyles(source.value, note, shared.tag);
  if (heading) {
    const admitted = new Map([...shared.attrs, ['role', 'heading'], ['aria-level', '4']]);
    shared.attrs = node.attrs.filter(attr => !attr.namespace && admitted.has(attr.name))
      .map(({ name }) => [name, admitted.get(name)]);
  }
  return shared;
}
