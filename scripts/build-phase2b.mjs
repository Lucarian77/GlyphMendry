import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { specimens } from '../prototype/phase-2a/specimen.mjs';

const root = new URL('../', import.meta.url);
const output = new URL('dist/phase-2b/', root);
const read = path => readFileSync(new URL(path, root), 'utf8').replaceAll('\r\n', '\n');
const mutate = (text, token, value) => {
  if (text.split(token).length !== 2) throw new Error(`Expected one ${token} slot`);
  return text.replace(token, () => value);
};
const hash = text => createHash('sha256').update(text);
const cspHash = text => `'sha256-${hash(text).digest('base64')}'`;
const jsLiteral = text => JSON.stringify(text).replaceAll('<', '\\u003c');
function bundle(source, extra = []) {
  const exe = fileURLToPath(new URL('node_modules/@esbuild/win32-x64/esbuild.exe', root));
  return execFileSync(exe, [
    source, '--bundle', '--platform=browser', '--format=iife', '--target=es2024',
    '--charset=ascii', '--legal-comments=inline', ...extra,
  ], { encoding: 'utf8', cwd: fileURLToPath(root), maxBuffer: 4 * 1024 * 1024 }).replaceAll('\r\n', '\n');
}

const worker = bundle('prototype/phase-2b/worker.mjs');
const bridge = bundle('prototype/phase-2b/browser.mjs', ['--global-name=admissionBridge']);
let clipboard = read('prototype/phase-2a/clipboard.js');
clipboard = mutate(clipboard, '/* PACKAGED_SPECIMEN */ null', jsLiteral(specimens));
clipboard = mutate(clipboard, '/* PACKAGED_CAPTURE_HANDLER */ null', `admissionBridge.setup(${jsLiteral(worker)})`);
const script = `(() => {\n${bridge}\n${clipboard}\n})();`;
if (/<\/script/i.test(script)) throw new Error('Unexpected HTML end tag in trusted script bundle');
const style = read('prototype/phase-2a/styles.css') + '\n#safe-preview { border: 1px solid GrayText; padding: 0.5rem; overflow-wrap: anywhere; }\n';
const policy = [
  "default-src 'none'", "connect-src 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'none'",
  "worker-src blob:", `script-src ${cspHash(script)}`, `style-src ${cspHash(style)}`, "style-src-attr 'none'",
  "require-trusted-types-for 'script'", 'trusted-types glyphmendry-parser-worker',
].join('; ');
let html = read('prototype/phase-2a/index.template.html');
html = mutate(html, 'Clipboard proof of concept</title>', 'Secure HTML proof of concept</title>');
html = mutate(html, 'Clipboard proof of concept. Use synthetic test data only.', 'Secure HTML proof of concept. Use synthetic test data only.');
html = mutate(html, '  </main>', `    <section aria-labelledby="admission-heading">
      <h2 id="admission-heading">HTML admission</h2>
      <p id="admission-state" role="status">No HTML submitted for inspection.</p>
      <p id="admission-loss"></p>
      <div id="safe-preview" aria-label="Inert formatting preview"></div>
      <h3>Export representation diagnostic</h3>
      <pre id="export-diagnostic" dir="ltr"></pre>
    </section>
  </main>`);
for (const [token, content] of [['%%POLICY%%', policy], ['%%STYLE%%', style], ['%%SCRIPT%%', script]]) {
  html = mutate(html, token, content);
}
const notices = [
  'GlyphMendry Phase 2B bundled component notices',
  'parse5 8.1.1 (MIT)\n' + read('node_modules/parse5/LICENSE').trim(),
  'entities 9.0.0 (BSD-2-Clause)\n' + read('node_modules/entities/LICENSE').trim(),
  'DOMPurify 3.5.1 (Apache-2.0 option)\n' + read('node_modules/dompurify/src/license_header').trim() +
    '\n' + read('node_modules/dompurify/LICENSE').trim(),
].join('\n\n') + '\n';
mkdirSync(output, { recursive: true });
for (const [name, content] of [['index.html', html], ['THIRD_PARTY_NOTICES.txt', notices]]) {
  writeFileSync(new URL(name, output), content, 'utf8');
  console.log(`${name} sha256 ${hash(content).digest('hex')}`);
}
