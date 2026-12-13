import { elements, limits, Refusal, voidElements } from '../../prototype/phase-2b/policy.mjs';
import { attributeValue, completeHeading } from './semantics.mjs';
import { policyIdentity, styleCountLimit, styleValue } from './styles.mjs';
import { serialize } from '../../prototype/phase-2b/serialize.mjs';

const allowedTags = new Set(elements);
const refusalReasons = new Set([
  'invalid-input', 'html-byte-limit', 'malformed-utf16', 'parser-error', 'parser-work-limit', 'parse-error-limit',
  'node-limit', 'depth-limit', 'attribute-count-limit', 'attribute-length-limit', 'text-limit', 'output-limit',
  'ambiguous-duplicate-attribute',
]);
const withholdingReasons = new Set(['unpreserved-provenance', 'serialization-structure-changed']);
const issueLimits = new Map([
  ['discarded-subtree', limits.nodes], ['discarded-attribute-text', limits.nodes],
  ['unwrapped-element', limits.nodes], ['comment', limits.nodes],
  ['attribute', limits.attributes], ['url-attribute', limits.attributes],
  ['style-declaration', limits.attributes * limits.attributeUnits],
  ['parser-correction', limits.parseErrors], ['html-line-ending-normalization', 1],
]);

function boundedFields(record, policy, ceiling) {
  if (record === null || typeof record !== 'object') return -1;
  const prototype = Object.getPrototypeOf(record);
  if (prototype !== Object.prototype && prototype !== null) return -1;
  // Real worker messages contain structured-clone data with enumerable string fields.
  // Stop at the first unexpected key or extra field, without reading getters.
  let count = 0;
  for (const key in record) {
    if (++count > ceiling || !Object.hasOwn(record, key)) return -1;
    const descriptor = Object.getOwnPropertyDescriptor(record, key);
    if (!Object.hasOwn(descriptor, 'value') || !policy(key, descriptor.value)) return -1;
  }
  return count;
}

function exactFields(record, keys) {
  return boundedFields(record, key => keys.includes(key), keys.length) === keys.length;
}

function list(value, limit) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || value.length > limit) return false;
  let count = 0;
  for (const key in value) {
    const index = Number(key);
    if (++count > value.length || String(index) !== key || !Number.isInteger(index) ||
        index < 0 || index >= value.length || !Object.hasOwn(value, key)) return false;
    if (!Object.hasOwn(Object.getOwnPropertyDescriptor(value, key), 'value')) return false;
  }
  return count === value.length;
}

const integer = (value, max, min = 0) => Number.isSafeInteger(value) && value >= min && value <= max;
const string = (value, max) => typeof value === 'string' && value.length <= max && value.isWellFormed();

function pairs(entries, max, accepts) {
  if (!list(entries, max)) return false;
  const used = new Set();
  for (const pair of entries) {
    if (!list(pair, 2) || pair.length !== 2) return false;
    const [name, value] = pair;
    if (!string(name, 32) || used.has(name) || !accepts(name, value)) return false;
    used.add(name);
  }
  return true;
}

function validModel(nodes, budget, discardedTextUnits) {
  let scheduled = 0;
  let attributeCount = 0;
  let textUnits = discardedTextUnits;
  const queue = [];
  const seen = new Set();
  function enqueue(children, depth) {
    if (!list(children, budget.nodes - scheduled)) return false;
    if (children.length && depth > limits.depth) return false;
    scheduled += children.length;
    for (const child of children) queue.push({ child, depth });
    return true;
  }
  if (!enqueue(nodes, 1)) return false;
  while (queue.length) {
    const { child, depth } = queue.pop();
    if (seen.has(child)) return false;
    seen.add(child);
    if (exactFields(child, ['text'])) {
      if (!string(child.text, limits.textUnits - textUnits)) return false;
      textUnits += child.text.length;
      continue;
    }
    if (!exactFields(child, ['tag', 'attrs', 'styles', 'children']) || !allowedTags.has(child.tag)) return false;
    if (!pairs(child.attrs, limits.attributesPerElement, (name, value) => {
      // Canonical absolute URLs may gain one slash relative to the bounded source attribute.
      const max = limits.attributeUnits + (name === 'href' || name === 'cite' ? 1 : 0);
      return string(value, max) && attributeValue(child.tag, name, value) === value;
    }) || !completeHeading(child.tag, child.attrs)) return false;
    if (!pairs(child.styles, styleCountLimit, (property, value) =>
      string(value, limits.attributeUnits) && styleValue(child.tag, property, value) === value)) return false;
    if (child.styles.reduce((units, [property, value]) => units + property.length + value.length + 4, -2) >
        limits.attributeUnits) return false;
    const count = child.attrs.length + Number(child.styles.length !== 0);
    attributeCount += count;
    if (count > limits.attributesPerElement || attributeCount > limits.attributes ||
        !enqueue(child.children, depth + 1) || (voidElements.has(child.tag) && child.children.length)) return false;
  }
  return true;
}

export function validateWorkerResponse(result) {
  if (exactFields(result, ['status', 'reason'])) {
    return result.status === 'refused' && refusalReasons.has(result.reason);
  }
  if (!exactFields(result, ['status', 'nodes', 'issues', 'discardedTextUnits', 'exportWithheld', 'exportHtml', 'budget']) ||
      result.status !== 'admitted') return false;
  const { budget, nodes, discardedTextUnits, issues, exportHtml, exportWithheld } = result;
  if (!exactFields(budget, ['operations', 'nodes']) ||
      !integer(budget.operations, limits.operations) || !integer(budget.nodes, limits.nodes) ||
      budget.nodes > budget.operations || !integer(discardedTextUnits, limits.textUnits)) return false;
  if (boundedFields(issues, (name, count) => integer(count, issueLimits.get(name), 1), issueLimits.size) < 0 ||
      (discardedTextUnits > 0 && !Object.hasOwn(issues, 'discarded-subtree')) ||
      (issues['discarded-attribute-text'] ?? 0) > (issues['discarded-subtree'] ?? 0)) return false;
  if (exportWithheld === null ? !string(exportHtml, limits.outputUnits) :
    (!withholdingReasons.has(exportWithheld) || exportHtml !== null)) return false;
  if (!validModel(nodes, budget, discardedTextUnits)) return false;
  if (exportWithheld !== null) return true;
  try {
    return serialize(nodes) === exportHtml;
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    return false;
  }
}

export function readWorkerResult(message) {
  if (!exactFields(message, ['policy', 'result']) || message.policy !== policyIdentity ||
      !validateWorkerResponse(message.result)) return null;
  return message.result;
}
