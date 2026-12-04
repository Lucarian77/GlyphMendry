import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Script } from 'node:vm';

const dist = new URL('../../dist/phase-2b/', import.meta.url);
const html = readFileSync(new URL('index.html', dist), 'utf8');
const notices = readFileSync(new URL('THIRD_PARTY_NOTICES.txt', dist), 'utf8');
const policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];

test('Phase 2B hashes exact inline bytes and retains deny-by-default CSP and private worker policy', () => {
  for (const tag of ['script', 'style']) {
    const body = html.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))[1];
    assert.ok(policy.includes(`${tag}-src 'sha256-${createHash('sha256').update(body).digest('base64')}'`));
    if (tag === 'script') assert.doesNotThrow(() => new Script(body));
  }
  for (const directive of ["default-src 'none'", "connect-src 'none'", "object-src 'none'", "form-action 'none'",
    "base-uri 'none'", "style-src-attr 'none'", 'worker-src blob:', "require-trusted-types-for 'script'",
    'trusted-types glyphmendry-parser-worker']) assert.ok(policy.includes(directive));
  assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval|allow-duplicates/);
  assert.doesNotMatch(html, /<script[^>]+src=|<link\b|%{2}[A-Z]+%{2}/i);
});

test('Phase 2B artifact includes only the three runtime package notices', () => {
  for (const name of ['parse5 8.1.1', 'entities 9.0.0', 'DOMPurify 3.5.1']) assert.ok(notices.includes(name));
  assert.match(notices, /Apache License/);
  assert.doesNotMatch(notices, /esbuild|Playwright|typescript/i);
});
