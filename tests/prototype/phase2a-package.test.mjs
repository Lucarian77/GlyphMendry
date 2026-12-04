import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Script } from 'node:vm';
import { specimens } from '../../prototype/phase-2a/specimen.mjs';

const directory = new URL('../../dist/phase-2a/', import.meta.url);
const app = readFileSync(new URL('index.html', directory), 'utf8');
const fixture = readFileSync(new URL('native-fixture.html', directory), 'utf8');
const digest = (source) => createHash('sha256').update(source).digest('base64');
const policy = (html) => html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];

test('standalone prototype hash-authorizes the exact inline script and stylesheet', () => {
  const script = app.match(/<script>([\s\S]*?)<\/script>/)[1];
  const style = app.match(/<style>([\s\S]*?)<\/style>/)[1];
  assert.doesNotThrow(() => new Script(script));
  assert.match(policy(app), /default-src 'none'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'/);
  assert.ok(policy(app).includes(`script-src 'sha256-${digest(script)}'`));
  assert.ok(policy(app).includes(`style-src 'sha256-${digest(style)}'`));
  assert.ok(policy(app).includes("require-trusted-types-for 'script'; trusted-types 'none'"));
  assert.doesNotMatch(policy(app), /'unsafe-inline'|'unsafe-eval'/);
  assert.ok(app.indexOf('Content-Security-Policy') < app.indexOf('<style>'));
  assert.doesNotMatch(app, /%%[A-Z]+%%|<script[^>]+src=|<link\b/i);
});

test('the native clipboard source is static, with only its fixed style hashes admitted', () => {
  assert.ok(fixture.includes(specimens.html));
  for (const [, declaration] of specimens.html.matchAll(/ style="([^"]+)"/g)) {
    assert.ok(policy(fixture).includes(`'sha256-${digest(declaration)}'`));
  }
  assert.doesNotMatch(fixture, /<script|\b(?:src|href)=/i);
});

test('packaged code binds fixed rich data and contains no dynamic HTML or network sink', () => {
  const script = app.match(/<script>([\s\S]*?)<\/script>/)[1];
  const literal = script.match(/const specimen = ([^\n]+);/)[1];
  assert.deepEqual(JSON.parse(literal), specimens);
  assert.match(script, /clipboard\.write\(\[new ClipboardItem/);
  assert.match(script, /new Blob\(\[specimen\.html\]/);
  assert.match(script, /clipboard\.writeText\(capture\.plain\)/);
  assert.doesNotMatch(script,
    /\b(?:innerHTML|outerHTML|insertAdjacentHTML|DOMParser|fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB|eval)\b|clipboard\.read(?:Text)?\s*\(/);
});
