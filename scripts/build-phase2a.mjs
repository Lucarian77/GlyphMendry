import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { specimens } from '../prototype/phase-2a/specimen.mjs';

const source = new URL('../prototype/phase-2a/', import.meta.url);
const output = new URL('../dist/phase-2a/', import.meta.url);
const read = (name) => readFileSync(new URL(name, source), 'utf8').replaceAll('\r\n', '\n');
const hashSource = (text) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;
const clipboard = read('clipboard.js');
const token = '/* PACKAGED_SPECIMEN */ null';
if (clipboard.split(token).length !== 2) throw new Error('Expected one specimen slot');
const script = clipboard.replace(token, () => JSON.stringify(specimens).replaceAll('<', '\\u003c'));
const style = read('styles.css');
const basePolicy = "default-src 'none'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
const policy = `${basePolicy}; script-src ${hashSource(script)}; style-src ${hashSource(style)}; require-trusted-types-for 'script'; trusted-types 'none'`;
const replacements = new Map([['POLICY', policy], ['SCRIPT', script], ['STYLE', style]]);
const html = read('index.template.html').replace(/%%([A-Z]+)%%/g, (_token, key) => {
  if (!replacements.has(key)) throw new Error(`Unknown template token: ${key}`);
  return replacements.get(key);
});

// A separate fixed source for native selection and clipboard comparison.
const styleHashes = [...specimens.html.matchAll(/ style="([^"]+)"/g)].map(([, css]) => hashSource(css));
const fixturePolicy = `${basePolicy}; style-src-attr 'unsafe-hashes' ${styleHashes.join(' ')}`;
const fixture = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="${fixturePolicy}">
  <title>GlyphMendry | Fixed native clipboard fixture</title>
</head>
<body>
${specimens.html}
</body>
</html>
`;

mkdirSync(output, { recursive: true });
for (const [name, content] of [['index.html', html], ['native-fixture.html', fixture]]) {
  writeFileSync(new URL(name, output), content, 'utf8');
  console.log(`${name} sha256 ${createHash('sha256').update(content).digest('hex')}`);
}
