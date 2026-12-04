import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const output = new URL('dist/phase-2c/', root);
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

const worker = bundle('prototype/phase-2b/worker.mjs');
const app = bundle('prototype/phase-2c/app.mjs', ['--global-name=glyphmendryApp']);
const script = `(() => {\n${app}\nglyphmendryApp.setup(${JSON.stringify(worker).replaceAll('<', '\\u003c')});\n})();`;
const html = packagePage('prototype/phase-2c/index.template.html', script, read('prototype/phase-2c/styles.css'),
  ['worker-src blob:', "style-src-attr 'none'", "require-trusted-types-for 'script'", 'trusted-types glyphmendry-parser-worker']);
const fixture = packagePage('prototype/phase-2c/native-fixture.template.html', bundle('prototype/phase-2c/native-fixture.mjs'),
  null, ["worker-src 'none'", "require-trusted-types-for 'script'", "trusted-types 'none'"]);
const notices = [
  'GlyphMendry Phase 2C bundled component notices',
  'parse5 8.1.1 (MIT)\n' + read('node_modules/parse5/LICENSE').trim(),
  'entities 9.0.0 (BSD-2-Clause)\n' + read('node_modules/entities/LICENSE').trim(),
  'DOMPurify 3.5.1 (Apache-2.0 option)\n' + read('node_modules/dompurify/src/license_header').trim() +
    '\n' + read('node_modules/dompurify/LICENSE').trim(),
].join('\n\n') + '\n';
mkdirSync(output, { recursive: true });
for (const [name, content] of [['index.html', html], ['native-fixture.html', fixture], ['THIRD_PARTY_NOTICES.txt', notices]]) {
  writeFileSync(new URL(name, output), content);
  console.log(`${name} sha256 ${hash(content).digest('hex')}`);
}
console.log(`worker sha256 ${hash(worker).digest('hex')}`);
