import { attributeValue as historicalAttributeValue, htmlNamespace } from '../../prototype/phase-2b/policy.mjs';

export function semanticHeading(node) {
  if (node.namespaceURI !== htmlNamespace || node.tagName !== 'div') return false;
  return node.attrs.some(attr => !attr.namespace && attr.name === 'role' && attr.value === 'heading') &&
    node.attrs.some(attr => !attr.namespace && attr.name === 'aria-level' && attr.value === '4');
}

export function attributeValue(tag, name, value) {
  if (tag === 'div' && ((name === 'role' && value === 'heading') ||
      (name === 'aria-level' && value === '4'))) return value;
  return historicalAttributeValue(tag, name, value);
}

export function completeHeading(tag, attributes) {
  if (tag !== 'div') return true;
  const heading = attributes.some(([name, value]) => name === 'role' && value === 'heading');
  return heading === attributes.some(([name]) => name === 'aria-level');
}
