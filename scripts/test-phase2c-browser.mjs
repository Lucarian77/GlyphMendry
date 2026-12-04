import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';
import { admitHtml } from '../prototype/phase-2b/admission.mjs';
import { clipboardFragment } from '../prototype/phase-2c/alignment.mjs';
import { startBrowser } from './phase2a-local-browser.mjs';

const channels = {
  chrome: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  edge: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
};
const channel = process.argv[2];
assert(Object.hasOwn(channels, channel), 'Specify chrome or edge');
const app = new URL('../dist/phase-2c/index.html', import.meta.url);
const fixture = new URL('../dist/phase-2c/native-fixture.html', import.meta.url);
const digest = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const workerBody = JSON.parse(readFileSync(app, 'utf8').match(/glyphmendryApp\.setup\(("(?:\\.|[^"\\])*")\)/)[1]);
const workerHash = createHash('sha256').update(workerBody).digest('hex');
const browser = await startBrowser(channels[channel]);
let passed = 0;
function record(check, details = {}) {
  passed++;
  console.log(JSON.stringify({ channel, check, outcome: 'pass', ...details }));
}

function instrument() {
  const NativeWorker = Worker;
  const urlCreate = URL.createObjectURL.bind(URL);
  const urlRevoke = URL.revokeObjectURL.bind(URL);
  const gm = window.gmC = {
    created: [], revoked: [], workers: [], hashes: [], csp: [], errors: [], native: [], mode: 'native', payload: null,
  };
  URL.createObjectURL = blob => {
    const url = urlCreate(blob);
    gm.created.push(url);
    gm.hashes.push(blob.arrayBuffer().then(bytes => crypto.subtle.digest('SHA-256', bytes)).then(hash =>
      Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')));
    return url;
  };
  URL.revokeObjectURL = url => { gm.revoked.push(url); urlRevoke(url); };
  addEventListener('securitypolicyviolation', event => gm.csp.push(event.effectiveDirective));
  addEventListener('error', event => gm.errors.push(event.error?.name ?? 'error'));
  addEventListener('unhandledrejection', () => gm.errors.push('unhandledrejection'));
  document.addEventListener('paste', event => {
    const data = event.clipboardData;
    gm.native.push({ trusted: event.isTrusted, types: [...(data?.types ?? [])],
      plain: data?.getData('text/plain'), html: data?.getData('text/html') });
  }, true);
  const add = HTMLElement.prototype.addEventListener;
  HTMLElement.prototype.addEventListener = function (type, listener, options) {
    if (type === 'paste' && this.id === 'intake') gm.submitSimulated = listener;
    return add.call(this, type, listener, options);
  };
  window.Worker = class {
    constructor(url) {
      this.entry = { url: String(url), native: gm.mode === 'native', cleared: false, terminated: 0, stringInput: false };
      gm.workers.push(this.entry);
      this.mode = gm.mode;
      if (this.entry.native) this.native = new NativeWorker(url);
    }
    set onmessage(value) {
      this.handler = value;
      if (this.native) this.native.onmessage = value;
    }
    set onerror(value) {
      this.error = value;
      if (this.native) this.native.onerror = value;
    }
    set onmessageerror(value) {
      this.messageError = value;
      if (this.native) this.native.onmessageerror = value;
    }
    postMessage(input) {
      this.entry.stringInput = typeof input === 'string';
      if (this.native) this.native.postMessage(input);
      else if (this.mode === 'held') gm.stale = this.handler;
      else if (this.mode === 'error') queueMicrotask(() => this.error?.({}));
      else queueMicrotask(() => this.handler?.({ data: gm.payload }));
    }
    terminate() {
      this.entry.terminated++;
      this.entry.cleared = this.handler === null && this.error === null && this.messageError === null;
      this.native?.terminate();
      this.native = null;
    }
  };
}

async function until(query, label) {
  for (let i = 0; i < 100; i++) {
    const value = await query();
    if (value) return value;
    await delay(40);
  }
  throw new Error(`Timed out: ${label}`);
}
const txt = (page, id) => page.evaluate(`document.getElementById(${JSON.stringify(id)}).textContent`);
const disabled = (page, id) => page.evaluate(`document.getElementById(${JSON.stringify(id)}).disabled`);
const status = (page, id, match) => until(async () => {
  const text = await txt(page, id);
  return match.test(text) && text;
}, String(match));

async function focus(page) {
  await page.call('Page.bringToFront');
  await until(() => page.evaluate('document.hasFocus()'), 'focused window');
}
async function open(url, { offline = false, workers = true } = {}) {
  const page = await browser.tab({ workers });
  await page.call('Page.addScriptToEvaluateOnNewDocument', { source: `(${instrument.toString()})()` });
  if (offline) {
    await page.call('Network.setCacheDisabled', { cacheDisabled: true });
    await page.call('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  }
  await page.call('Page.navigate', { url: url.href });
  await until(() => page.evaluate(`location.href === ${JSON.stringify(url.href)} && document.readyState === 'complete'`), 'direct file loaded');
  await focus(page);
  return page;
}
async function click(page, selector, allowDisabled = false) {
  const [x, y, off] = await page.evaluate(`(() => {
    const e = document.querySelector(${JSON.stringify(selector)});
    if (!e) throw Error('missing test control');
    e.scrollIntoView({block:'center'}); const r=e.getBoundingClientRect();
    return [r.x+r.width/2,r.y+r.height/2,e.disabled === true];
  })()`);
  assert(allowDisabled || !off, `Disabled ${selector}`);
  for (const type of ['mousePressed', 'mouseReleased']) {
    await page.call('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  }
}
async function nativePaste(page, selector) {
  await focus(page);
  await click(page, selector);
  const prior = await page.evaluate('gmC.native.length');
  await page.call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Control', code: 'ControlLeft', windowsVirtualKeyCode: 17, modifiers: 2 });
  try {
    for (const type of ['rawKeyDown', 'keyUp']) {
      await page.call('Input.dispatchKeyEvent', { type, key: 'v', code: 'KeyV', windowsVirtualKeyCode: 86, modifiers: 2 });
    }
  } finally {
    await page.call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Control', code: 'ControlLeft', windowsVirtualKeyCode: 17 });
  }
  const event = await until(() => page.evaluate(`gmC.native.length > ${prior} && gmC.native.at(-1)`), 'new native paste');
  assert(event?.trusted);
  return event;
}
async function simulate(page, plain, html, mode = 'native', payload = null) {
  // Exercise the packaged paste callback without using OS clipboard data.
  await page.evaluate(`(() => {
    const input = ${JSON.stringify({ plain, html, mode, payload })};
    gmC.mode = input.mode; gmC.payload = input.payload;
    const data = { 'text/plain': input.plain, 'text/html': input.html };
    gmC.submitSimulated({ isTrusted: true, preventDefault() {}, clipboardData: {
      types: Object.keys(data).filter(key => data[key] !== null), getData: key => data[key],
    } });
  })()`);
}
async function configure(page, end, mode = 'prose') {
  await page.evaluate(`(() => {
    const p=document.getElementById('profile'); p.value = ${JSON.stringify(mode)};
    p.dispatchEvent(new Event('change'));
    const e=document.getElementById('end'); e.value = ${JSON.stringify(String(end))};
    e.dispatchEvent(new Event('input'));
  })()`);
  if (mode === 'prose') await click(page, '#attest');
  await click(page, '#scan');
}
async function selectApply(page) {
  await click(page, '#findings input:not(:disabled)');
  await click(page, '#apply');
  await until(async () => !(await disabled(page, 'copy-rich')), 'validated rich result');
}
async function fixtureCopy(page, selector) {
  await focus(page);
  await click(page, selector);
  await status(page, 'fixture-status', /fixture copied/);
}
async function nativeExample(page, target, which, expected) {
  const start = performance.now();
  await fixtureCopy(target, which);
  const original = await nativePaste(page, '#intake');
  assert.deepEqual(original.types, ['text/plain', 'text/html']);
  assert(original.plain.includes('\u00a0'));
  const elapsed = Number((performance.now() - start).toFixed(2));
  await status(page, 'alignment', /Exact alignment/);
  await click(page, '#scan');
  assert.equal(await page.evaluate("document.querySelectorAll('#findings input:not(:disabled)').length"), 0);
  await configure(page, original.plain.length);
  assert(await disabled(page, 'copy-rich'));
  await selectApply(page);
  const preview = await page.evaluate(`(() => {
    const root = document.getElementById('result-preview');
    const link = root.querySelector('a');
    return { text: root.textContent, hasLiveLink: !!link?.hasAttribute('href'),
      style: getComputedStyle(root.firstElementChild)[${JSON.stringify(expected.styleProperty)}] };
  })()`);
  assert.equal(preview.style, expected.styleValue);
  assert.equal(preview.hasLiveLink, false);
  await click(page, '#copy-rich');
  await status(page, 'copy-status', /^Reviewed rich result copied/);
  const received = await nativePaste(target, '#destination');
  assert.deepEqual(received.types, ['text/plain', 'text/html']);
  assert.equal(received.plain, original.plain.replace('\u00a0', ' '));
  const before = admitHtml(clipboardFragment(original.html));
  const after = admitHtml(clipboardFragment(received.html));
  assert.equal(before.status, 'admitted');
  assert.equal(after.status, 'admitted');
  assert.equal(after.exportHtml, before.exportHtml.replace('\u00a0', ' '));
  assert.equal(after.exportWithheld, null);
  await focus(page);
  return { nativeTrustedPaste: true, formats: received.types, previewStyle: preview.style, captureElapsedMs: elapsed };
}

async function network(page, url) {
  const evidence = await page.evaluate('(async()=>({created:gmC.created,revoked:gmC.revoked,hashes:await Promise.all(gmC.hashes),workers:gmC.workers,csp:gmC.csp,errors:gmC.errors}))()');
  assert.deepEqual([...evidence.created].sort(), [...evidence.revoked].sort());
  assert.equal(new Set(evidence.created).size, evidence.created.length);
  assert(evidence.hashes.every(hash => hash === workerHash));
  assert(evidence.workers.every(worker => worker.cleared && worker.terminated === 1 && worker.stringInput));
  assert.deepEqual(evidence.csp, []);
  assert.deepEqual(evidence.errors, []);
  const events = page.events();
  const requests = events.filter(event => event.method === 'Network.requestWillBeSent');
  const extra = requests.filter(({ params }) => !(params.type === 'Document' && params.request.url === url.href) &&
    !(params.type === 'Script' && evidence.created.includes(params.request.url)));
  assert.equal(extra.length, 0);
  assert.equal(events.filter(event => event.method === 'Network.loadingFailed' && event.params.blockedReason).length, 0);
  assert.equal(events.filter(event => event.method === 'Log.entryAdded' && event.params.entry.source === 'security').length, 0);
  assert.deepEqual(events.filter(event => event.method === 'Page.frameNavigated').map(event => event.params.frame.url), [url.href]);
  assert.deepEqual(page.workers().monitorFailures, []);
  return { created: evidence.created.length, revoked: evidence.revoked.length, terminated: evidence.workers.length,
    nativeWorkers: evidence.workers.filter(worker => worker.native).length, observedWorkerTargets: page.workers().count,
    unexpectedRequests: 0, blockedRequests: 0, unexpectedSecurityEvents: 0, workerSha256: workerHash };
}

try {
  const page = await open(app);
  const destination = await open(fixture, { workers: false });
  assert.deepEqual(await page.evaluate('[location.protocol,isSecureContext,Boolean(trustedTypes),navigator.onLine]'),
    ['file:', true, true, true]);
  record('direct file application and separate fixture', { browser: browser.version.product, appSha256: digest(app), fixtureSha256: digest(fixture) });

  record('native styled paragraph round trip retains an unselected NBSP', await nativeExample(page, destination, '#fixture-one',
    { styleProperty: 'fontSize', styleValue: '18px' }));
  const originalExcerpt = await txt(page, 'original-text');
  await click(page, '#restore');
  assert.equal(await txt(page, 'original-text'), originalExcerpt);
  assert.equal(await txt(page, 'result-text'), '');
  assert(await disabled(page, 'copy-rich'));
  assert.equal(await page.evaluate("document.getElementById('profile').value"), 'inspect-only');
  await click(page, '#scan');
  assert.equal(await page.evaluate("document.querySelectorAll('#findings input:not(:disabled)').length"), 0);
  record('restored original requires fresh attestation and selection');

  record('native heading and nested style round trip preserves protected citation and link', await nativeExample(page, destination, '#fixture-two',
    { styleProperty: 'color', styleValue: 'rgb(0, 0, 255)' }));
  await browser.send('Browser.setPermission', { permission: { name: 'clipboard-write' }, setting: 'denied' });
  try {
    await click(page, '#copy-rich');
    await status(page, 'copy-status', /denied/);
  } finally {
    await browser.send('Browser.resetPermissions');
  }
  await page.evaluate("gmC.originalSupports = ClipboardItem.supports; ClipboardItem.supports = () => false");
  await click(page, '#copy-rich');
  await status(page, 'copy-status', /MIME support unavailable/);
  await page.evaluate('ClipboardItem.supports = gmC.originalSupports; delete gmC.originalSupports');
  await page.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined})");
  await click(page, '#copy-rich');
  await status(page, 'copy-status', /API unavailable/);
  await page.evaluate('delete navigator.clipboard');
  record('actual focused denial and simulated unavailable clipboard API/MIME without automatic downgrade', { simulatedCapabilities: true });

  await click(page, '#select-plain');
  assert(await page.evaluate("!document.querySelector('#manual').hidden"));
  await page.evaluate(`(() => {
    gmC.writes = [];
    function deferred(format) { gmC.writes.push(format); return new Promise((resolve,reject) => { gmC.resolve=resolve; gmC.reject=reject; }); }
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
      write: () => deferred('rich'), writeText: () => deferred('plain')
    }});
  })()`);
  await click(page, '#copy-rich');
  assert(await page.evaluate("!document.querySelector('#write-pending').hidden && document.querySelector('#manual').hidden"));
  await simulate(page, 'a\u00a0b', '<p>a\u00a0b</p>');
  await status(page, 'alignment', /Exact alignment/);
  assert(await page.evaluate("[...document.querySelectorAll('[id^=copy-]:is(button), [id^=select-]')].every(b=>b.disabled)"));
  await page.evaluate('gmC.reject(new DOMException("Synthetic denial","NotAllowedError"))');
  await until(() => page.evaluate("document.querySelector('#write-pending').hidden"), 'pending cleared');
  assert.equal(await txt(page, 'copy-status'), '');
  await click(page, '#copy-original');
  await click(page, '#restore');
  assert(await page.evaluate("!document.querySelector('#write-pending').hidden"));
  await page.evaluate('gmC.resolve()');
  await until(() => page.evaluate("document.querySelector('#write-pending').hidden"), 'pending cleared after restore');
  assert.equal(await txt(page, 'copy-status'), '');
  await click(page, '#copy-original');
  await click(page, '#reset');
  assert(await page.evaluate("!document.querySelector('#write-pending').hidden && document.querySelector('#manual-text').value === ''"));
  await page.evaluate('gmC.resolve()');
  await until(() => page.evaluate("document.querySelector('#write-pending').hidden"), 'pending cleared after reset');
  assert.equal(await txt(page, 'copy-status'), '');
  assert.deepEqual(await page.evaluate('gmC.writes'), ['rich', 'plain', 'plain']);
  await page.evaluate('delete navigator.clipboard');
  record('pending write lock survives replacement, restoration and reset; stale feedback suppressed', { simulatedTiming: true });

  await simulate(page, 'a\u00a0b', '<p>a\u00a0b</p>', 'held');
  await click(page, '#reset');
  await page.evaluate(`gmC.stale({data:${JSON.stringify(admitHtml('<p>a\u00a0b</p>'))}}); delete gmC.stale`);
  assert.equal(await txt(page, 'capture-status'), 'No paste captured.');
  assert.equal(await txt(page, 'alignment'), '');
  await simulate(page, 'a\u00a0b', '<p>a\u00a0b</p>', 'reply', null);
  await status(page, 'alignment', /worker-response-invalid/);
  assert.equal(await txt(page, 'original-preview'), '');
  await simulate(page, 'a\u00a0b', '<p>a\u00a0b</p>', 'reply', { ...admitHtml('<p>synthetic</p>'), issues: null });
  await status(page, 'alignment', /worker-response-invalid/);
  await simulate(page, 'a\u00a0b', '<p>a\u00a0b</p>', 'error');
  await status(page, 'alignment', /parser-worker/);
  record('stale original worker, malformed replies and parser error fail closed', { simulatedWorkerResponses: true });

  await simulate(page, 'a\u00a0b', '<p>a\u00a0b</p>');
  await status(page, 'alignment', /Exact alignment/);
  await configure(page, 3);
  await click(page, '#findings input:not(:disabled)');
  await page.evaluate("gmC.mode='held'");
  await click(page, '#apply');
  await status(page, 'result-text', /Validating/);
  await simulate(page, 'a\u00a0b', '<p>a\u00a0b</p>');
  await status(page, 'alignment', /Exact alignment/);
  await page.evaluate(`gmC.stale({data:${JSON.stringify(admitHtml('<p>a b</p>'))}}); delete gmC.stale`);
  assert(await disabled(page, 'copy-rich'));
  assert.equal(await txt(page, 'result-preview'), '');
  record('same-text replacement invalidates pending validated-export reply', { simulatedWorkerTiming: true });

  await simulate(page, 'a\u00a0b', '<p>a\u00a0b</p>');
  await status(page, 'alignment', /Exact alignment/);
  await configure(page, 3);
  await click(page, '#findings input:not(:disabled)');
  await page.evaluate(`gmC.mode='reply'; gmC.payload=${JSON.stringify(admitHtml('<em>a b</em>'))}`);
  await click(page, '#apply');
  await status(page, 'result-text', /export-reparse/);
  assert(await disabled(page, 'copy-rich'));
  assert.equal(await txt(page, 'result-preview'), '');
  record('well-formed but foreign transformed model cannot publish or export', { simulatedWorkerResponse: true });

  await simulate(page, 'a\u00a0b', '<p>a\u00a0b</p>');
  await status(page, 'alignment', /Exact alignment/);
  await configure(page, 3);
  await click(page, '#findings input:not(:disabled)');
  await page.evaluate("gmC.originalEqual = Node.prototype.isEqualNode; Node.prototype.isEqualNode = () => false");
  await click(page, '#apply');
  await status(page, 'result-text', /secondary-check/);
  await page.evaluate("Node.prototype.isEqualNode = gmC.originalEqual; delete gmC.originalEqual");
  assert.equal(await txt(page, 'result-preview'), '');
  assert(await disabled(page, 'copy-rich'));
  assert(await disabled(page, 'copy-plain'));
  assert.equal(await disabled(page, 'copy-original'), false);
  record('secondary transformed DOM mismatch withholds both reviewed formats', { simulatedSecondaryDifference: true });

  const hostile = '<p>a\u00a0b</p><img src="https://fixture.invalid/resource"><iframe src="file:///synthetic"></iframe>' +
    '<svg><use href="https://fixture.invalid/svg"/></svg><template><cite>Hidden attribution</cite></template>';
  await simulate(page, 'a\u00a0b', hostile);
  await status(page, 'alignment', /unpreserved-provenance/);
  assert.equal(await txt(page, 'original-preview'), 'a\u00a0b');
  await configure(page, 3);
  assert(await disabled(page, 'apply'));
  assert(await disabled(page, 'copy-rich'));
  assert(await disabled(page, 'copy-plain'));
  for (const [plain, html, match] of [
    ['a\u00a0b', '<p>a b</p>', /flavor-mismatch/],
    ['a\u00a0b', '<p>a\u00a0b', /unverified-source-equivalence/],
    ['a\u00a0b', '<p>\ud800</p>', /malformed-utf16/],
    [null, '<p>a\u00a0b</p>', /invalid-plain-flavor/],
    ['a\u00a0b', '', /empty-html/],
  ]) {
    await simulate(page, plain, html);
    await status(page, 'alignment', match);
    assert(await disabled(page, 'copy-rich'));
  }
  record('hostile HTML, provenance loss, malformed, mismatched, absent and empty flavors fail closed', { simulatedPasteInput: true });

  await simulate(page, 'a\u00a0b', null);
  await configure(page, 3, 'source-code');
  assert(await disabled(page, 'apply'));
  await configure(page, 3, 'markdown');
  assert(await disabled(page, 'apply'));
  await configure(page, 3);
  await click(page, '#findings input:not(:disabled)');
  await click(page, '#apply');
  assert.equal(await txt(page, 'result-text'), '"a b"');
  assert(await disabled(page, 'copy-rich'));
  await click(page, '#copy-plain');
  await status(page, 'copy-status', /Plain text copied/);
  const plainPaste = await nativePaste(destination, '#destination');
  assert.deepEqual(plainPaste.types, ['text/plain']);
  assert.equal(plainPaste.plain, 'a b');
  await focus(page);
  record('plain-only reviewed export and report-only profiles use distinct actions', { nativeTrustedPaste: true });

  const offline = await open(app, { offline: true });
  assert.equal(await offline.evaluate('navigator.onLine'), false);
  record('fresh isolated offline native two-flavor round trip', await nativeExample(offline, destination, '#fixture-one',
    { styleProperty: 'fontSize', styleValue: '18px' }));
  await simulate(offline, 'a\u00a0b', hostile);
  await status(offline, 'alignment', /unpreserved-provenance/);
  record('ordinary and offline worker lifecycle and resource isolation', {
    ordinary: await network(page, app), offline: await network(offline, app), destination: await network(destination, fixture),
  });

  const negative = await open(app, { workers: false });
  const denied = await negative.evaluate(`(() => [
    () => { document.createElement('div').innerHTML = '<b>sample</b>'; },
    () => trustedTypes.createPolicy('default', {createHTML: x=>x}),
    () => trustedTypes.createPolicy('glyphmendry-parser-worker', {createScriptURL: x=>x}),
    () => new Worker('blob:null/00000000-0000-0000-0000-000000000000')
  ].map(operation => { try { operation(); return false; } catch (error) { return error.name === 'TypeError'; } }))()`);
  assert.deepEqual(denied, [true, true, true, true]);
  const csp = await until(() => negative.evaluate('gmC.csp.length >= 4 && gmC.csp'), 'four intended Trusted Types denials');
  record('isolated Trusted Types negative controls', { expectedViolations: csp });
  console.log(JSON.stringify({ channel, completedChecks: passed }));
} finally {
  await browser.close();
}
