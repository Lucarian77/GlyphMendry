import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'parse5';

const output = new URL('../../dist/app/', import.meta.url);
const read = name => readFileSync(new URL(name, output), 'utf8');
const html = read('index.html');
const hash = (value, encoding) => createHash('sha256').update(value).digest(encoding);
function elements(node) {
  return (node.childNodes ?? []).flatMap(child => child.tagName ? [child, ...elements(child)] : elements(child));
}
const getAttr = (node, name) => node.attrs.find(attr => attr.name === name)?.value;
const tree = elements(parse(html));

test('APP-B05 the packaged tab title decodes exactly as UTF-8', () => {
  const title = tree.find(node => node.tagName === 'title');
  assert.equal(title?.childNodes.map(node => node.value).join(''), 'GlyphMendry — Clipboard workspace');
});

test('APP-B01 packaged inline script and stylesheet match the full restrictive CSP', () => {
  const scripts = tree.filter(node => node.tagName === 'script');
  const styles = tree.filter(node => node.tagName === 'style');
  assert.equal(scripts.length, 1);
  assert.equal(styles.length, 1);
  const csp = tree.find(node => node.tagName === 'meta' && getAttr(node, 'http-equiv') === 'Content-Security-Policy');
  const script = hash(scripts[0].childNodes[0].value, 'base64');
  const style = hash(styles[0].childNodes[0].value, 'base64');
  assert(csp);
  assert(tree.indexOf(csp) < tree.indexOf(scripts[0]) && tree.indexOf(csp) < tree.indexOf(styles[0]));
  assert.deepEqual(getAttr(csp, 'content').split('; ').sort(), [
    "default-src 'none'", "connect-src 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'none'",
    "worker-src blob:", "style-src-attr 'none'", "require-trusted-types-for 'script'",
    'trusted-types glyphmendry-parser-worker', "script-src 'sha256-"+script+"'", "style-src 'sha256-"+style+"'",
  ].sort());
});

test('APP-B02 the professional authored worker matches its pin and the historical worker retains its pin', () => {
  const workerSource = page => JSON.parse(page.match(/glyphmendryApp\.setup\(("(?:\\.|[^"\\])*")\)/)[1]);
  const historical = readFileSync(new URL('../../dist/phase-2c/index.html', import.meta.url), 'utf8');
  const actual = workerSource(html);
  assert.equal(hash(workerSource(historical), 'hex'), 'c64d6eb3e9b5d2974689c572e444238501dde760d82737873853617ee3ab2123');
  assert.equal(hash(actual, 'hex'), '413e95987bfda83779900985416cd5ce07101c6adda399809939a46499c5d698');
  assert.match(actual, /glyphmendry-professional-css-r2/);
});

test('APP-B03 no resource URLs or document-ingress surface in the release page', () => {
  assert.deepEqual(readdirSync(output).sort(), ['THIRD_PARTY_NOTICES.txt', 'index.html']);
  assert(tree.every(item => getAttr(item, 'contenteditable') === undefined));
  for (const node of tree) {
    assert(!['form','iframe','link','embed','object','img','video','audio'].includes(node.tagName), node.tagName);
    assert.notEqual(getAttr(node, 'type'), 'file');
    for (const attr of node.attrs) {
      assert(!/^on|^src|^style$/.test(attr.name), attr.name);
      if (attr.name === 'href') assert.match(attr.value, /^#/);
    }
  }
  const notices = read('THIRD_PARTY_NOTICES.txt');
  assert.match(notices, /Copyright \(c\) 2026 Adrian Lucaci/);
  assert.match(notices, /Unicode 18\.0\.0.*Unicode License v3/);
  assert.match(notices, /parse5 8\.1\.1 \(MIT\)/);
  assert.match(notices, /entities 9\.0\.0 \(BSD-2-Clause\)/);
  assert.match(notices, /DOMPurify 3\.5\.1 \(Apache-2\.0 option\)/);
});

test('APP-B04 unique IDs, real control labels and status regions in the packaged UI', () => {
  const ids = tree.map(node => getAttr(node, 'id')).filter(Boolean);
  assert.deepEqual(ids, Array.from(new Set(ids)));
  const controls = tree.filter(node => ['select','textarea','input'].includes(node.tagName));
  const labeled = new Set(tree.filter(node => node.tagName === 'label').map(node => getAttr(node,'for')));
  for (const control of controls) {
    const id = getAttr(control,'id');
    assert(labeled.has(id), id);
  }
  for (const id of ['capture-status','format-status','result-empty','page-status','copy-status','review-feedback','write-pending']) {
    assert.equal(getAttr(tree.find(node => getAttr(node,'id') === id),'role'),'status',id);
  }
  const heading = tree.find(node => getAttr(node,'id') === 'result-title');
  assert.equal(heading?.tagName,'h2');
  assert.equal(heading.childNodes.map(node => node.value).join(''),'Output text');
  assert(tree.some(node => node.tagName === 'section' && getAttr(node,'aria-labelledby') === 'result-title'));
  for (const [id, name] of [['result-readable', 'Output plain text'], ['result-preview', 'Output formatted preview']]) {
    assert.equal(getAttr(tree.find(node => getAttr(node, 'id') === id), 'aria-label'), name);
  }
});

test('APP-B06 the packaged notices contain complete verified licenses and retain upstream inline attribution', () => {
  const source = name => readFileSync(new URL('../../' + name, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  const babel = source('licenses/BABEL-HELPERS-MIT.txt');
  const esbuild = source('licenses/ESBUILD-GENERATED-MIT.txt');
  assert.equal(hash(babel, 'hex'), '4be9d87b56a306293223b490c0d0b245e9e94f39884147bf051a6c7b825aeb30');
  assert.equal(hash(esbuild, 'hex'), 'b40ec5baec7bb34fa5b1c09521fa3cd52d5fad7adafed74932a2010d3612a681');
  const notices = [
    'GlyphMendry bundled component notices',
    'GlyphMendry (MIT)\n' + source('LICENSE').trim(),
    'Unicode 18.0.0 character names, categories and control aliases (Unicode License v3)\n' +
      source('data/unicode/18.0.0/UNICODE-LICENSE.txt').trim(),
    'parse5 8.1.1 (MIT)\n' + source('node_modules/parse5/LICENSE').trim(),
    'entities 9.0.0 (BSD-2-Clause)\n' + source('node_modules/entities/LICENSE').trim(),
    'DOMPurify 3.5.1 (Apache-2.0 option)\n' + source('node_modules/dompurify/src/license_header').trim() +
      '\n' + source('node_modules/dompurify/LICENSE').trim(),
    'Babel helpers 7.29.16 (MIT), bundled through DOMPurify 3.5.1\n' + babel.trim(),
    'esbuild 0.28.2 generated module support (MIT)\n' + esbuild.trim(),
  ].join('\n\n') + '\n';
  assert.equal(read('THIRD_PARTY_NOTICES.txt'), notices);
  const upstream = source('node_modules/dompurify/dist/purify.es.mjs');
  for (const text of ['@license DOMPurify 3.5.1', 'regenerator-runtime -- Copyright']) {
    const attribution = upstream.split('\n').find(line => line.startsWith('/*! ' + text));
    assert(attribution, text);
    assert(html.includes(attribution), text);
  }
});

test('APP-B07 display controls, separate workflow states and About are present in the offline package', () => {
  const byId = id => tree.find(node => getAttr(node, 'id') === id);
  for (const [id, name] of [['show-invisible', 'Visualize characters'], ['show-changes', 'Show changes']]) {
    assert.equal(getAttr(byId(id), 'type'), 'checkbox');
    assert(byId(getAttr(byId(id), 'aria-describedby')));
    const label = tree.find(node => getAttr(node, 'for') === id);
    assert(label.childNodes.some(child => child.value?.trim() === name));
  }
  assert.equal(byId('copy-plain').tagName, 'button');
  assert.equal(byId('copy-plain').childNodes[0].value, 'Copy as plain text');
  assert.notEqual(byId('format-badge'), byId('processing-badge'));
  const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
  assert.equal(byId('app-version').childNodes[0].value, 'Version ' + pkg.version);
  assert(!tree.some(node => node.tagName === 'link'));
});
