import { limits, Refusal, voidElements } from './policy.mjs';

const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (text) => text.replace(/[&<>"']/g, character => escapes[character]);
const attr = (name, value) => ` ${name}="${escape(value)}"`;

export function serialize(nodes) {
  const chunks = [];
  let length = 0;
  function append(chunk) {
    length += chunk.length;
    if (length > limits.outputUnits) throw new Refusal('output-limit');
    chunks.push(chunk);
  }
  function write(node) {
    if ('text' in node) {
      append(escape(node.text));
      return;
    }
    append(`<${node.tag}`);
    for (const [name, value] of node.attrs) append(attr(name, value));
    if (node.styles.length) append(attr('style', node.styles.map(([name, value]) => `${name}: ${value}`).join('; ')));
    append('>');
    if (voidElements.has(node.tag)) return;
    // HTML parsing consumes a single newline immediately following a pre start tag.
    if (node.tag === 'pre' && node.children[0]?.text?.startsWith('\n')) append('\n');
    for (const child of node.children) write(child);
    append(`</${node.tag}>`);
  }
  for (const node of nodes) write(node);
  return chunks.join('');
}
