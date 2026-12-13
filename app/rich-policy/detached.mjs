import createDOMPurify from 'dompurify';
import { attributes, elements } from '../../prototype/phase-2b/policy.mjs';
import { cssParts, extendedProperty } from './styles.mjs';

function matchesLonghands(style, property, value) {
  if (property === 'margin') {
    const [top, right = top, bottom = top] = value.split(' ');
    return style.marginTop === top && style.marginRight === right &&
      style.marginBottom === bottom && style.marginLeft === right;
  }
  if (property === 'border-bottom') {
    return style.borderBottomWidth === '0px' && style.borderBottomStyle === 'none' &&
      style.borderBottomColor === 'rgb(22, 23, 26)';
  }
  return true;
}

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
      const [cssValue, priority] = cssParts(node.tag, property, value);
      element.style.setProperty(property, cssValue, priority);
      if (!element.style.getPropertyValue(property)) throw new Error('Unsupported browser CSS value');
    }
    for (const [property, value] of node.styles) {
      if (!extendedProperty(property)) continue;
      const [cssValue, priority] = cssParts(node.tag, property, value);
      if (element.style.getPropertyValue(property) !== cssValue ||
          element.style.getPropertyPriority(property) !== priority || !matchesLonghands(element.style, property, cssValue)) {
        throw new Error('Browser did not retain the admitted CSS declaration');
      }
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
    ALLOWED_ATTR: [...attributes, 'aria-level'],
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
