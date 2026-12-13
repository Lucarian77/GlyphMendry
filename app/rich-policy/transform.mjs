import { serialize } from '../../prototype/phase-2b/serialize.mjs';
import { validateWorkerResponse } from './response.mjs';
import { projectRich } from './projection.mjs';
import { mappedContext } from '../../prototype/phase-2c/review.mjs';

const failure = reason => ({ ok: false, reason });
const equivalent = (left, right) => JSON.stringify(left) === JSON.stringify(right);

function update(text, edits) {
  const slices = [];
  let start = 0;
  for (const edit of edits) {
    slices.push(text.slice(start, edit.start), String.fromCharCode(edit.replacementCodeUnit));
    start = edit.end;
  }
  slices.push(text.slice(start));
  return slices.join('');
}

function atPath(nodes, path) {
  let node;
  for (const index of path) {
    node = nodes[index];
    nodes = node.children;
  }
  return node;
}

function preservesModel(before, after, operations, parent = []) {
  if (before.length !== after.length) return false;
  return before.every((node, index) => {
    const path = [...parent, index];
    const next = after[index];
    if (Object.hasOwn(node, 'text')) {
      const expected = operations.get(path.join('.'));
      return next.text === (expected ?? node.text);
    }
    return next.tag === node.tag && equivalent(next.attrs, node.attrs) && equivalent(next.styles, node.styles) &&
      preservesModel(node.children, next.children, operations, path);
  });
}

export function transform(review, transaction) {
  const result = review.apply(transaction);
  if (!result.ok) return result;
  const { revision, alignment } = transaction.view;
  const plain = result.value.revision.text;
  if (result.value.appliedCount !== transaction.plan.edits.length) return failure('plain-result-mismatch');
  if (revision.capture.html === null) return { ok: true, draft: { plain, html: null } };
  if (!alignment || revision.admission?.status !== 'admitted') return failure('rich-inspection-only');
  const source = revision.admission.nodes;
  const nodes = structuredClone(source);
  const grouped = new Map();
  for (const edit of transaction.plan.edits) {
    const mapping = mappedContext(alignment, edit);
    if (!mapping) return failure('edit-mapping');
    const original = atPath(source, mapping.path);
    const start = edit.start - mapping.start;
    const end = edit.end - mapping.start;
    if (end - start !== 1 || original.text.charCodeAt(start) !== edit.expectedCodeUnit ||
        original.text.slice(start - 1, end + 1) !== revision.capture.plain.slice(edit.start - 1, edit.end + 1)) {
      return failure('edit-mapping');
    }
    if (!grouped.has(mapping)) grouped.set(mapping, []);
    const edits = grouped.get(mapping);
    if (edits.length && edits.at(-1).end > start) return failure('edit-mapping');
    edits.push({ start, end, replacementCodeUnit: edit.replacementCodeUnit });
  }
  const changed = new Map();
  for (const [mapping, edits] of grouped) {
    const before = atPath(source, mapping.path).text;
    const after = update(before, edits);
    atPath(nodes, mapping.path).text = after;
    changed.set(mapping.path.join('.'), after);
  }
  const projection = projectRich(nodes, plain, alignment.profile);
  if (projection.status !== 'aligned' || !equivalent(projection.segments, alignment.segments)) return failure('changed-rendered-alignment');
  if (!preservesModel(source, nodes, changed)) return failure('changed-formatting');
  try {
    const html = serialize(nodes);
    if (!validateWorkerResponse({ ...revision.admission, nodes, exportHtml: html })) return failure('invalid-transformed-model');
    return { ok: true, draft: { plain, html, nodes } };
  } catch {
    return failure('serialization-limit');
  }
}

export function verifyReparse(draft, response) {
  return validateWorkerResponse(response) && response.status === 'admitted' && response.exportWithheld === null &&
    !response.discardedTextUnits && Object.keys(response.issues).length === 0 &&
    response.exportHtml === draft.html && equivalent(response.nodes, draft.nodes);
}
