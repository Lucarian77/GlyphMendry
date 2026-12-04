import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Script } from 'node:vm';

const dist = new URL('../../dist/', import.meta.url);
const load = file => readFileSync(new URL(file, dist), 'utf8');
const hash = bytes => createHash('sha256').update(bytes).digest('base64');
const scriptBody = html => html.match(/<script>([\s\S]*?)<\/script>/)[1];
const workerPayload = (html, anchor) => JSON.parse(scriptBody(html).match(
  new RegExp(anchor + '\\(("(?:\\\\.|[^"\\\\])*")\\)'))[1]);
const page = load('phase-2c/index.html');
const fixture = load('phase-2c/native-fixture.html');

test('Phase 2C and native fixture CSP authorizes only exact authored inline bytes', () => {
  for (const html of [page, fixture]) {
    const policy = html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
    assert(policy.includes(`script-src 'sha256-${hash(scriptBody(html))}'`));
    assert(policy.includes("default-src 'none'") && policy.includes("connect-src 'none'"));
    assert(policy.includes("require-trusted-types-for 'script'"));
    assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval|allow-duplicates/);
    assert.doesNotMatch(html, /<script[^>]+src=|<link\b|%%[A-Z]+%%/i);
    assert.doesNotThrow(() => new Script(scriptBody(html)));
  }
  const style = page.match(/<style>([\s\S]*?)<\/style>/)[1];
  assert(page.includes(`style-src 'sha256-${hash(style)}'`));
  assert(page.includes('worker-src blob:') && page.includes('trusted-types glyphmendry-parser-worker'));
  assert(fixture.includes("worker-src 'none'") && fixture.includes("trusted-types 'none'"));
});

test('Phase 2C embeds the same data-only worker bytes and same licensed runtime components as Phase 2B', () => {
  const baseline = load('phase-2b/index.html');
  const actual = workerPayload(page, 'glyphmendryApp.setup');
  assert.equal(actual, workerPayload(baseline, 'admissionBridge.setup'));
  assert.equal(load('phase-2c/THIRD_PARTY_NOTICES.txt').replace('Phase 2C', 'Phase 2B'), load('phase-2b/THIRD_PARTY_NOTICES.txt'));
});
