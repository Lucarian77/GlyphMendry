import { defaultTreeAdapter, parseFragment } from 'parse5';
import { htmlInputRefusal, limits, protectedAttributeLoss, protectedNode, Refusal } from '../../prototype/phase-2b/policy.mjs';
import { elementPolicy } from './styles.mjs';
import { semanticHeading } from './semantics.mjs';
import { serialize } from '../../prototype/phase-2b/serialize.mjs';

function parse(html) {
  let operations = 0;
  let createdNodes = 0;
  let attributes = 0;
  let errors = 0;
  const allocations = new Set(['createElement', 'createCommentNode', 'insertText', 'insertTextBefore']);

  function checkAttributes(attrs) {
    attributes += attrs.length;
    if (attrs.length > limits.attributesPerElement || attributes > limits.attributes) throw new Refusal('attribute-count-limit');
    if (attrs.some(attr => attr.value.length > limits.attributeUnits)) throw new Refusal('attribute-length-limit');
  }

  const adapter = Object.fromEntries(Object.entries(defaultTreeAdapter).map(([name, action]) => [name, function (...args) {
    if (++operations > limits.operations) throw new Refusal('parser-work-limit');
    if (allocations.has(name) && ++createdNodes > limits.nodes) throw new Refusal('node-limit');
    if (name === 'createElement') checkAttributes(args[2]);
    if (name === 'adoptAttributes') checkAttributes(args[1]);
    return action.apply(this, args);
  }]));
  const root = parseFragment(html, {
    treeAdapter: adapter,
    scriptingEnabled: false,
    onParseError(error) {
      if (error.code === 'duplicate-attribute') throw new Refusal('ambiguous-duplicate-attribute');
      if (++errors > limits.parseErrors) throw new Refusal('parse-error-limit');
    },
  });
  return { root, errors, operations, createdNodes };
}

function project(root) {
  let textUnits = 0;
  let discardedTextUnits = 0;
  let provenanceWithheld = false;
  const issues = Object.create(null);
  function note(name) { issues[name] = (issues[name] ?? 0) + 1; }
  function withhold() { provenanceWithheld = true; }
  const nodes = [];
  function visit(node, children, depth, inheritedProtection) {
    if (depth > limits.depth) throw new Refusal('depth-limit');
    const ownProtection = protectedNode(node) || semanticHeading(node);
    const protectedContext = inheritedProtection || ownProtection;
    const discardProtection = () => {
      if (ownProtection || node.attrs?.some(attr => protectedAttributeLoss(attr, protectedContext) ||
        (protectedContext && ['alt', 'value', 'placeholder'].includes(attr.name) && attr.value.trim()))) withhold();
    };
    if (!children) discardProtection();
    if (node.nodeName === '#text') {
      textUnits += node.value.length;
      if (textUnits > limits.textUnits) throw new Refusal('text-limit');
      if (!children) {
        discardedTextUnits += node.value.length;
        if (protectedContext && node.value.trim()) withhold();
      }
      else if (children.at(-1)?.text !== undefined) children.at(-1).text += node.value;
      else children.push({ text: node.value });
      return;
    }
    if (node.nodeName === '#comment') {
      if (/provenance|citation|disclosure|attribution/i.test(node.data)) withhold();
      if (children && !/^\s*(?:StartFragment|EndFragment)?\s*$/.test(node.data)) note('comment');
      return;
    }
    let destination = children;
    if (children && node.tagName) {
      const selected = elementPolicy(node, note, withhold, protectedContext);
      if (selected.action === 'discard') {
        discardProtection();
        destination = null;
      } else if (selected.action === 'keep') {
        destination = [];
        children.push({ tag: selected.tag, attrs: selected.attrs, styles: selected.styles, children: destination });
      }
    }
    for (const child of node.childNodes ?? []) visit(child, destination, depth + 1, protectedContext);
    for (const child of node.content?.childNodes ?? []) visit(child, null, depth + 1, protectedContext);
  }
  for (const child of root.childNodes) visit(child, nodes, 1, false);
  return { nodes, issues, discardedTextUnits, provenanceWithheld };
}

export function admitHtml(html) {
  const refused = htmlInputRefusal(html);
  if (refused) return { status: 'refused', reason: refused };
  try {
    const parsed = parse(html);
    const model = project(parsed.root);
    if (parsed.errors) model.issues['parser-correction'] = parsed.errors;
    if (html.includes('\r')) model.issues['html-line-ending-normalization'] = 1;
    let exportHtml = null;
    let exportWithheld = model.provenanceWithheld ? 'unpreserved-provenance' : null;
    if (!exportWithheld) {
      const serialized = serialize(model.nodes);
      const reparsed = project(parse(serialized).root);
      if (JSON.stringify(reparsed.nodes) === JSON.stringify(model.nodes)) exportHtml = serialized;
      else exportWithheld = 'serialization-structure-changed';
    }
    return {
      status: 'admitted',
      nodes: model.nodes,
      issues: model.issues,
      discardedTextUnits: model.discardedTextUnits,
      exportWithheld,
      exportHtml,
      budget: { operations: parsed.operations, nodes: parsed.createdNodes },
    };
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    return { status: 'refused', reason: error.reason };
  }
}
