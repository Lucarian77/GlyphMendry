import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const output = new URL('dist/app/', root);
const read = path => readFileSync(new URL(path, root), 'utf8').replaceAll('\r\n', '\n');
const hash = contents => createHash('sha256').update(contents);
const hashPolicy = (kind, contents) => `${kind}-src 'sha256-${hash(contents).digest('base64')}'`;
const noResources = ["default-src 'none'", "connect-src 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'none'"];

function bundle(source, options = []) {
  const exe = fileURLToPath(new URL('node_modules/@esbuild/win32-x64/esbuild.exe', root));
  return execFileSync(exe, [source, '--bundle', '--platform=browser', '--format=iife', '--target=es2024',
    '--charset=ascii', '--legal-comments=inline', ...options],
  { encoding: 'utf8', cwd: fileURLToPath(root), maxBuffer: 4 * 1024 * 1024 }).replaceAll('\r\n', '\n');
}

function packagePage(template, script, style, extra) {
  if (/<\/script/i.test(script)) throw new Error('Unexpected HTML end tag in trusted bundle');
  const directives = [...noResources, hashPolicy('script', script), ...extra];
  if (style !== null) directives.push(hashPolicy('style', style));
  const slots = { POLICY: directives.join('; '), SCRIPT: script };
  if (style !== null) slots.STYLE = style;
  let page = read(template);
  for (const [slot, value] of Object.entries(slots)) {
    const key = `%%${slot}%%`;
    if (page.split(key).length !== 2) throw new Error('Missing or duplicate build slot');
    page = page.replace(key, () => value);
  }
  return page;
}

const historicalWorker = bundle('prototype/phase-2b/worker.mjs');
if (hash(historicalWorker).digest('hex') !== 'c64d6eb3e9b5d2974689c572e444238501dde760d82737873853617ee3ab2123') {
  throw new Error('Authored worker differs from the reviewed baseline');
}
const worker = bundle('app/rich-policy/worker.mjs');
if (hash(worker).digest('hex') !== '413e95987bfda83779900985416cd5ce07101c6adda399809939a46499c5d698') {
  throw new Error('Authored professional worker differs from its pinned source');
}
const app = bundle('app/controller.mjs', ['--global-name=glyphmendryApp']);
const script = `(() => {\n${app}\nglyphmendryApp.setup(${JSON.stringify(worker).replaceAll('<', '\\u003c')});\n})();`;
const html = packagePage('app/index.template.html', script, read('app/styles.css'),
  ['worker-src blob:', "style-src-attr 'none'", "require-trusted-types-for 'script'", 'trusted-types glyphmendry-parser-worker']);
const notices = [
  'GlyphMendry bundled component notices',
  'GlyphMendry (MIT)\n' + read('LICENSE').trim(),
  'Unicode 18.0.0 character names, categories and control aliases (Unicode License v3)\n' +
    read('data/unicode/18.0.0/UNICODE-LICENSE.txt').trim(),
  'parse5 8.1.1 (MIT)\n' + read('node_modules/parse5/LICENSE').trim(),
  'entities 9.0.0 (BSD-2-Clause)\n' + read('node_modules/entities/LICENSE').trim(),
  'DOMPurify 3.5.1 (Apache-2.0 option)\n' + read('node_modules/dompurify/src/license_header').trim() +
    '\n' + read('node_modules/dompurify/LICENSE').trim(),
  'Babel helpers 7.29.16 (MIT), bundled through DOMPurify 3.5.1\n' + read('licenses/BABEL-HELPERS-MIT.txt').trim(),
  'esbuild 0.28.2 generated module support (MIT)\n' + read('licenses/ESBUILD-GENERATED-MIT.txt').trim(),
].join('\n\n') + '\n';
mkdirSync(output, { recursive: true });
for (const [name, content] of [['index.html', html], ['THIRD_PARTY_NOTICES.txt', notices]]) {
  writeFileSync(new URL(name, output), content);
  console.log(`${name} sha256 ${hash(content).digest('hex')}`);
}
console.log(`historical worker sha256 ${hash(historicalWorker).digest('hex')}`);
console.log(`professional worker sha256 ${hash(worker).digest('hex')}`);
