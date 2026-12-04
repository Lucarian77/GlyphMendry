import createDOMPurify from 'dompurify';
import { attributes, elements } from './policy.mjs';

function makeTree(document, parent, nodes, preview) {
  for (const node of nodes) {
    if (Object.hasOwn(node, 'text')) {
      parent.appendChild(document.createTextNode(node.text));
      continue;
    }
    const element = document.createElement(node.tag);
    for (const [name, value] of node.attrs) {
      if (preview && (name === 'href' || name === 'cite')) continue;
      element.setAttribute(name, value);
    }
    for (const [property, value] of node.styles) {
      element.style.setProperty(property, value);
      if (!element.style.getPropertyValue(property)) throw new Error('Unsupported browser CSS value');
    }
    makeTree(document, element, node.children, preview);
    parent.appendChild(element);
  }
}

export function verifiedPreview(window, nodes) {
  // The browser response handler validates the complete model before this DOM boundary.
  const document = window.document;
  const scratch = document.implementation.createHTMLDocument('');
  const detached = scratch.createElement('div');
  makeTree(scratch, detached, nodes, false);
  const before = detached.cloneNode(true);
  const purifier = createDOMPurify(window);
  if (!purifier.isSupported) return null;
  // DOMPurify's Node in-place branch uses no TrustedHTML parsing sink.
  const result = purifier.sanitize(detached, {
    IN_PLACE: true,
    TRUSTED_TYPES_POLICY: null,
    RETURN_TRUSTED_TYPE: false,
    ALLOWED_TAGS: ['#text', ...elements],
    ALLOWED_ATTR: [...attributes],
    ADD_URI_SAFE_ATTR: attributes.filter(name => name.startsWith('data-') || name === 'role'),
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    ALLOW_UNKNOWN_PROTOCOLS: false,
    KEEP_CONTENT: false,
    SANITIZE_DOM: true,
  });
  if (result !== detached || purifier.removed.length || !before.isEqualNode(detached)) return null;
  const preview = document.createDocumentFragment();
  makeTree(document, preview, nodes, true);
  return preview;
}
