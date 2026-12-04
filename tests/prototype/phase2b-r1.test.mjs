import assert from 'node:assert/strict';
import test from 'node:test';
import { admitHtml } from '../../prototype/phase-2b/admission.mjs';
import { limits } from '../../prototype/phase-2b/policy.mjs';
import { validateWorkerResponse } from '../../prototype/phase-2b/response.mjs';

const accepted = html => {
  const result = admitHtml(html);
  assert.equal(result.status, 'admitted');
  assert(validateWorkerResponse(structuredClone(result)));
  return result;
};

for (const [description, markup] of [
  ['metadata value case', ['author', 'AUTHOR', 'AuThOr'].map(key => `<meta name="${key}" content="Example author">`)],
  ['metadata key and alternate metadata fields', ['<META NAME="AUTHOR">', '<meta PROPERTY="article:AUTHOR">', '<meta ITEMPROP="sOuRcE">']],
  ['note identifiers for each role', ['doc-noteref', 'doc-footnote', 'doc-endnote'].map(role => `<p id="n1" role="${role}">Visible</p>`)],
  ['unrepresentable note destinations', ['<a role="doc-noteref" href="#n1">1</a>', '<a role="doc-endnote" href="file:///synthetic">1</a>']],
  ['nested and unwrapped note structure', ['<p role="doc-footnote"><span id="n1">Visible</span></p>', '<section role="doc-endnote">Visible</section>', '<p role="doc-endnote" aria-details="n1">Visible</p>']],
  ['recognition of a note role in a discarded role list', ['<p role="note DOC-FOOTNOTE">Visible</p>']],
  ['citations in omitted content', ['<template><template><cite>Source</cite></template></template>', '<object><cite>Source</cite></object>', '<svg><foreignObject><cite>Source</cite></foreignObject></svg>', '<cite><object>Source</object></cite>', '<cite><img alt="Source"></cite>']],
  ['recognized unsupported attributes and comments', ['<p data-authorship="Example">Visible</p>', '<!-- Citation: example -->', '<template><!-- attribution --></template>']],
]) {
  test(`recognized provenance loss withholds export for ${description}`, () => {
    for (const html of markup) {
      const result = accepted(html + '<p>Anchor</p>');
      assert.equal(result.exportWithheld, 'unpreserved-provenance', html);
      assert.equal(result.exportHtml, null, html);
      assert.deepEqual(result.nodes.at(-1).children, [{ text: 'Anchor' }]);
      assert.equal(Object.hasOwn(result.issues, 'unicode-correction'), false);
    }
  });
}

test('supported provenance is preserved and unrelated presentation loss still exports', () => {
  const result = accepted('<p id="layout">Layout</p><p data-disclosure="Example">Note <cite>Example work</cite> ' +
    '<a role="DOC-NOTEREF" data-attribution="Example author" href="https://fixture.invalid">1</a></p>');
  assert.equal(result.exportWithheld, null);
  assert.equal(result.exportHtml, '<p>Layout</p><p data-disclosure="Example">Note <cite>Example work</cite> ' +
    '<a role="doc-noteref" data-attribution="Example author" href="https://fixture.invalid/">1</a></p>');
  assert.equal(result.issues.attribute, 1);
});

test('accepts exact response variants and actual bounded parser refusals', () => {
  accepted('');
  accepted('<p title="Example" style="color: rgba(1, 2, 3, .5); text-decoration: underline">Example</p><hr>');
  accepted('<template>Discarded sample text</template>');
  for (const html of [null, '<p x=x X=y>', '<p>\ud800</p>', '<div>'.repeat(50)]) {
    const result = admitHtml(html);
    assert.equal(result.status, 'refused');
    assert(validateWorkerResponse(result));
  }
  assert(validateWorkerResponse({ status: 'refused', reason: 'parser-error' }));
  assert(validateWorkerResponse({ ...accepted('Example'), exportWithheld: 'serialization-structure-changed', exportHtml: null }));
});

test('rejects invalid envelopes and unrecognized refusal responses', () => {
  for (const value of [null, undefined, 1, true, '', [], new Map(), { status: 'other' },
    { status: 'refused', reason: 'unknown' }, { status: 'refused', reason: ['parser-error'] },
    { status: 'refused', reason: 'parser-error', extra: 0 }, { status: 'admitted' },
    { ...accepted(''), extra: 0 }, Object.create({ status: 'refused', reason: 'parser-error' })]) {
    assert.equal(validateWorkerResponse(value), false);
  }
  const getter = { status: 'refused', get reason() { assert.fail('getter invoked'); } };
  assert.equal(validateWorkerResponse(getter), false);
});

for (const [description, modify] of [
  ['missing exact response field', r => { delete r.exportHtml; }],
  ['wrong status', r => { r.status = 'processing'; }],
  ['malformed or unknown loss diagnostics', r => { r.issues = null; }],
  ['unrecognized loss key', r => { r.issues = { unknown: 1 }; }],
  ['invalid count', r => { r.issues = { comment: -1 }; }],
  ['implausible count', r => { r.issues = { 'parser-correction': limits.parseErrors + 1 }; }],
  ['out-of-range discarded text', r => { r.discardedTextUnits = limits.textUnits + 1; }],
  ['discarded text with no reported subtree', r => { r.discardedTextUnits = 1; }],
  ['invalid discarded attribute diagnostics', r => { r.issues = { 'discarded-attribute-text': 1 }; }],
  ['oversized operation budget', r => { r.budget.operations = limits.operations + 1; }],
  ['non-integer node budget', r => { r.budget.nodes = 1.5; }],
  ['impossible node budget', r => { r.budget.operations = 0; }],
  ['underreported model size', r => { r.budget.nodes = 1; }],
  ['unknown budget fields', r => { r.budget.extra = 1; }],
  ['invalid tag', r => { r.nodes[0].tag = 'img'; }],
  ['tag-inapplicable attribute', r => { r.nodes[0].attrs.push(['href', 'https://fixture.invalid/']); }],
  ['removed structural attribute', r => { r.nodes[0].attrs.push(['id', 'synthetic']); }],
  ['invalid attribute value', r => { r.nodes[0].attrs.push(['dir', 'bad']); }],
  ['invalid URL', r => { r.nodes[0].tag = 'a'; r.nodes[0].attrs.push(['href', 'file:///synthetic']); }],
  ['non-canonical URL', r => { r.nodes[0].tag = 'a'; r.nodes[0].attrs.push(['href', 'https://fixture.invalid']); }],
  ['duplicate attributes', r => { r.nodes[0].attrs.push(['dir', 'rtl'], ['dir', 'ltr']); }],
  ['invalid tuple', r => { r.nodes[0].attrs.push(['title', 'Example', 1]); }],
  ['unknown style property', r => { r.nodes[0].styles.push(['background-image', 'none']); }],
  ['invalid style value', r => { r.nodes[0].styles.push(['color', 'not-defined']); }],
  ['non-canonical style value', r => { r.nodes[0].styles.push(['font-size', '01px']); }],
  ['duplicate styles', r => { r.nodes[0].styles.push(['color', 'red'], ['color', 'blue']); }],
  ['invalid text', r => { r.nodes[0].children[0].text = '\ud800'; }],
  ['invalid attrs member type', r => { r.nodes[0].attrs = {}; }],
  ['void element with children', r => { r.nodes[0].tag = 'br'; }],
  ['mixed node variants', r => { r.nodes[0].text = 'Example'; }],
  ['oversized text', r => { r.nodes[0].children[0].text = 'x'.repeat(limits.textUnits + 1); }],
  ['oversized attribute', r => { r.nodes[0].attrs.push(['title', 'x'.repeat(limits.attributeUnits + 1)]); }],
  ['oversized node list', r => { r.nodes.length = limits.nodes + 1; }],
  ['sparse node list', r => { delete r.nodes[0]; }],
  ['excessive depth', r => {
    r.budget = { nodes: limits.nodes, operations: limits.operations };
    for (let i = 0; i < limits.depth; i++) r.nodes = [{ tag: 'p', attrs: [], styles: [], children: r.nodes }];
  }],
  ['self-reference', r => { r.nodes[0].children.push(r.nodes[0]); }],
  ['duplicate node identity', r => { r.nodes[0].children.push(r.nodes[0].children[0]); }],
  ['export with a withholding reason', r => { r.exportWithheld = 'unpreserved-provenance'; }],
  ['absent export without a reason', r => { r.exportHtml = null; }],
  ['unknown withholding reason', r => { r.exportWithheld = 'unknown'; r.exportHtml = null; }],
  ['oversized export', r => { r.exportHtml = 'x'.repeat(limits.outputUnits + 1); }],
  ['export disagrees with the validated model', r => { r.exportHtml = '<p>Different</p>'; }],
]) {
  test(`worker response rejects ${description}`, () => {
    const result = accepted('<p>Example</p>');
    modify(result);
    assert.equal(validateWorkerResponse(result), false);
  });
}
