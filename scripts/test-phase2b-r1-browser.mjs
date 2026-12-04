import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { startBrowser } from './phase2a-local-browser.mjs';

const artifact = new URL('../dist/phase-2b/index.html', import.meta.url);
const exe = fileURLToPath(new URL('../node_modules/@esbuild/win32-x64/esbuild.exe', import.meta.url));
const expectedWorker = execFileSync(exe, ['prototype/phase-2b/worker.mjs', '--bundle', '--platform=browser',
  '--format=iife', '--target=es2024', '--charset=ascii', '--legal-comments=inline'],
{ cwd: fileURLToPath(new URL('../', import.meta.url)), encoding: 'utf8' }).replaceAll('\r\n', '\n');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const expectedHash = sha256(expectedWorker);
const binaries = {
  chrome: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  edge: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
};
const channel = process.argv[2] ?? 'chrome';
assert(Object.hasOwn(binaries, channel), 'Specify chrome or edge');
const probeMode = process.argv[3];
assert([undefined, '--probe-only', '--probe-assertion-failure'].includes(probeMode), 'Unknown R1 probe option');
let browser = await startBrowser(binaries[channel]);
let checks = 0;
function record(check, details = {}) {
  checks++;
  console.log(JSON.stringify({ channel, check, outcome: 'pass', ...details }));
}

function observe() {
  const NativeWorker = Worker;
  const create = URL.createObjectURL.bind(URL);
  const revoke = URL.revokeObjectURL.bind(URL);
  const element = Document.prototype.createElement;
  const text = Document.prototype.createTextNode;
  const schedule = window.setTimeout.bind(window);
  const probe = window.r1 = {
    mode: 'native', created: [], released: [], hashes: [], workers: [], active: new Set(), received: [],
    csp: [], errors: [], sinks: 0, measuring: false,
  };
  // The separate CDP control holds a real Worker for inspection. Ordinary
  // admission and the deadline scenario still use the application's timer.
  window.setTimeout = (callback, ms, ...args) =>
    schedule(callback, probe.mode === 'native-held' && ms === 2000 ? 15000 : ms, ...args);
  URL.createObjectURL = blob => {
    if (probe.mode === 'allocation-failure') throw new Error('Synthetic allocation failure');
    const url = create(blob);
    probe.created.push(url);
    probe.hashes.push(blob.arrayBuffer().then(bytes => crypto.subtle.digest('SHA-256', bytes))
      .then(hash => Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')));
    return url;
  };
  URL.revokeObjectURL = url => { probe.released.push(url); revoke(url); };
  Document.prototype.createElement = function (...args) {
    if (probe.measuring) probe.sinks++;
    return element.apply(this, args);
  };
  Document.prototype.createTextNode = function (...args) {
    if (probe.measuring) probe.sinks++;
    return text.apply(this, args);
  };
  addEventListener('securitypolicyviolation', event => probe.csp.push(event.effectiveDirective));
  addEventListener('error', event => probe.errors.push(event.error?.name ?? 'error'));
  addEventListener('unhandledrejection', () => probe.errors.push('rejection'));
  window.Worker = class {
    constructor(url) {
      if (probe.mode === 'constructor-failure') throw new Error('Synthetic constructor failure');
      this.entry = { mode: probe.mode, url: String(url), terminations: 0, cleared: false };
      probe.workers.push(this.entry);
      probe.active.add(this.entry.url);
      if (['native', 'native-held'].includes(this.entry.mode)) {
        this.native = new NativeWorker(url);
        if (this.entry.mode === 'native-held') {
          this.native.addEventListener('message', event => {
            if (Array.isArray(event.data)) probe.workerDenial = event.data;
            else if (event.data?.status === 'admitted') probe.workerReady = true;
          });
        }
      }
    }
    set onmessage(handler) {
      this.message = handler;
      if (this.native && this.entry.mode === 'native') this.native.onmessage = handler;
    }
    set onerror(handler) {
      this.error = handler;
      if (this.native) this.native.onerror = handler;
    }
    set onmessageerror(handler) {
      this.messageError = handler;
      if (this.native) this.native.onmessageerror = handler;
    }
    postMessage(value) {
      probe.received.push({ type: typeof value, units: value.length, plainString: value === probe.input });
      if (this.entry.mode === 'post-failure') throw new Error('Synthetic post failure');
      if (this.native) { this.native.postMessage(value); return; }
      if (this.entry.mode === 'held') { probe.stale = this.message; return; }
      if (this.entry.mode === 'timeout') return;
      const payload = probe.payload;
      if (this.entry.mode === 'error') queueMicrotask(() => this.error?.({}));
      else if (this.entry.mode === 'messageerror') queueMicrotask(() => this.messageError?.({}));
      else queueMicrotask(() => this.message?.({ data: payload }));
    }
    terminate() {
      this.entry.terminations++;
      this.entry.cleared = this.message === null && this.error === null && this.messageError === null;
      probe.active.delete(this.entry.url);
      this.native?.terminate();
      this.native = null;
    }
  };
}
async function poll(query, label, maxTries = 115) {
  for (let tries = 0; tries < maxTries; tries++) {
    const response = await query();
    if (response) return response;
    await delay(40);
  }
  throw new Error('Timed out waiting for ' + label);
}
async function open({ offline = false, workerProbe } = {}) {
  const page = await browser.tab({ workers: true, workerProbe });
  await page.call('Page.addScriptToEvaluateOnNewDocument', { source: '(' + observe.toString() + ')()' });
  if (offline) {
    await page.call('Network.setCacheDisabled', { cacheDisabled: true });
    await page.call('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  }
  await page.call('Page.navigate', { url: artifact.href });
  await poll(() => page.evaluate('!!document.getElementById("intake") && document.readyState === "complete"'), 'file');
  await page.call('Page.bringToFront');
  return page;
}
const fields = page => page.evaluate("['admission-state','safe-preview','admission-loss','export-diagnostic'].map(id => document.getElementById(id).textContent)");
async function decision(page, prefix) {
  return poll(async () => {
    const result = await fields(page);
    return result[0].includes(prefix) && result;
  }, prefix);
}
async function paste(page, html, mode = 'native', payloadExpression = 'null') {
  await page.evaluate(`(() => {
    Object.assign(r1, { mode: ${JSON.stringify(mode)}, input: ${JSON.stringify(html)}, payload: ${payloadExpression} });
    const data = new DataTransfer();
    data.setData('text/plain', 'Synthetic independent capture');
    data.setData('text/html', r1.input);
    document.getElementById('intake').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  })()`);
}
async function denied(page, reason) {
  const result = await decision(page, 'HTML refused (' + reason + ')');
  assert.deepEqual(result.slice(1), ['', '', '']);
  assert.equal(await page.evaluate("document.getElementById('copy-plain').disabled"), false);
}
function resourceSummary(page, owned) {
  const requests = page.events().filter(event => event.method === 'Network.requestWillBeSent');
  const navigation = page.events().filter(event => event.method === 'Page.frameNavigated');
  const unexpected = requests.filter(({ params }) => !(params.request.url === artifact.href && params.type === 'Document') &&
    !(owned.includes(params.request.url) && params.type === 'Script'));
  const blocked = page.events().filter(({ method, params }) => method === 'Network.loadingFailed' && params.blockedReason);
  const security = page.events().filter(({ method, params }) => method === 'Log.entryAdded' && params.entry.source === 'security');
  assert.equal(unexpected.length, 0);
  assert.equal(blocked.length, 0);
  assert.equal(security.length, 0);
  assert.deepEqual(navigation.map(({ params }) => params.frame.url), [artifact.href]);
  assert.deepEqual(page.workers().monitorFailures, []);
  return { documentNavigations: navigation.length, workerTargets: page.workers().count, unexpected: 0, blocked: 0, securityLogs: 0 };
}
async function lifecycle(page, expectedAllocationsWithoutWorker) {
  const evidence = await page.evaluate('(async () => ({ created:r1.created, released:r1.released, active:r1.active.size, workers:r1.workers, hashes:await Promise.all(r1.hashes), received:r1.received, errors:r1.errors, csp:r1.csp }))()');
  assert.equal(new Set(evidence.created).size, evidence.created.length);
  assert.deepEqual([...evidence.released].sort(), [...evidence.created].sort());
  assert.equal(evidence.created.length - evidence.workers.length, expectedAllocationsWithoutWorker);
  assert.equal(evidence.active, 0);
  assert(evidence.workers.every(worker => worker.terminations === 1 && worker.cleared && evidence.created.includes(worker.url)));
  assert(evidence.hashes.every(hash => hash === expectedHash));
  assert(evidence.received.every(value => value.type === 'string' && value.plainString));
  assert.deepEqual(evidence.errors, []);
  assert.deepEqual(evidence.csp, []);
  return { created: evidence.created.length, revoked: evidence.released.length, terminated: evidence.workers.length,
    native: evidence.workers.filter(worker => worker.mode === 'native').length, active: 0,
    workerSha256: expectedHash, inputMessages: evidence.received.length, ...resourceSummary(page, evidence.created) };
}

async function connectionProbe() {
  let probeScheduled = false;
  const probe = await open({ workerProbe: async call => {
    // The authored worker's own response confirms its entry point has run and
    // its initial message handler has returned before the debugger injects the control.
    await poll(() => probe.evaluate('r1.workerReady === true'), 'authored worker readiness');
    await call('Runtime.enable');
    const reply = await call('Runtime.evaluate', {
      expression: `(() => {
        const violation = new Promise(resolve => {
          const timeout = setTimeout(() => resolve(null), 700);
          self.addEventListener('securitypolicyviolation', event => {
            clearTimeout(timeout); resolve(event.effectiveDirective);
          }, { once: true });
        });
        const denied = fetch('data:text/plain,R1-local-csp-control')
          .then(() => false, error => error.name === 'TypeError');
        void Promise.all([violation, denied]).then(result => self.postMessage(result));
        return 'probe scheduled';
      })()`,
      returnByValue: true,
    });
    assert.equal(reply.exceptionDetails, undefined);
    assert.equal(reply.result.value, 'probe scheduled');
    probeScheduled = true;
  } });
  await paste(probe, '<p>Intentional local negative control</p>', 'native-held');
  await poll(() => {
    assert.deepEqual(probe.workers().monitorFailures, []);
    return probeScheduled && probe.events().some(({ method, params }) =>
      method === 'Log.entryAdded' && params.entry.source === 'security');
  }, 'worker CSP log', 290);
  const outcome = await poll(async () => {
    assert.deepEqual(probe.workers().monitorFailures, []);
    return probe.evaluate('r1.workerDenial ?? null');
  }, 'worker fetch outcome');
  assert.deepEqual(outcome, ['connect-src', true]);
  assert.deepEqual(probe.workers().monitorFailures, []);
  await probe.evaluate("document.getElementById('reset').click()");
  assert.equal(await probe.evaluate('r1.active.size === 0 && r1.created.length === 1 && r1.released[0] === r1.created[0] && r1.workers[0].terminations === 1'), true);
  if (probeMode === '--probe-assertion-failure') {
    assert.deepEqual(outcome, ['connect-src', false], 'Deliberate false expectation must fail the isolated assertion');
  }
  record('isolated actual Blob-worker connect-src negative control', {
    expectedWorkerCspViolation: outcome[0], localDataOnly: true,
    diagnosticDeadlineExtended: true, authoredWorkerReady: true,
    workerSecurityLogs: probe.events().filter(({ method, params }) =>
      method === 'Log.entryAdded' && params.entry.source === 'security').length,
  });
}

async function ordinaryAndOfflineChecks() {
  const page = await open();
  assert.deepEqual(await page.evaluate('[location.protocol,isSecureContext,Boolean(trustedTypes),navigator.onLine]'), ['file:', true, true, true]);
  record('direct-file packaged candidate', { browser: browser.version.product, sha256: sha256(readFileSync(artifact)) });
  for (const html of [
    '<meta name="AUTHOR" content="Example author"><p>Visible</p>',
    '<p role="doc-footnote" id="n1">Visible</p>',
    '<a role="doc-noteref" href="#n1">Visible</a>',
    '<p role="doc-endnote" aria-details="n1">Visible</p>',
    '<template><cite>Hidden source</cite></template><p>Visible</p>',
  ]) {
    await paste(page, html);
    const [, preview, diagnostics, exported] = await decision(page, 'HTML admitted');
    assert.equal(preview, 'Visible');
    assert.match(diagnostics, /Export withheld \(unpreserved-provenance\)/);
    assert.equal(exported, '');
  }
  await paste(page, '<a data-citation="example" href="https://fixture.invalid/example">Visible</a>');
  assert.match((await decision(page, 'HTML admitted'))[3], /href="https:\/\/fixture\.invalid\/example"/);
  assert.equal(await page.evaluate("document.querySelector('#safe-preview a').hasAttribute('href')"), false);
  record('native worker provenance losses and supported inert destination', { fixtures: 6 });

  const valid = "({ status:'admitted',nodes:[{text:'Synthetic'}],issues:{},discardedTextUnits:0,exportWithheld:null,exportHtml:'Synthetic',budget:{operations:30,nodes:2} })";
  await page.evaluate('r1.measuring = true; r1.sinks = 0');
  for (const reply of ['null', '42', '[]',
    "({status:'refused',reason:'unrecognized private content'})",
    '({...'+valid+',issues:null})',
    '({...'+valid+",nodes:[{tag:'img',attrs:[['src','file:///synthetic-r1']],styles:[],children:[]}]})",
    '({...'+valid+",nodes:[{tag:'a',attrs:[['href','file:///synthetic-r1']],styles:[],children:[]}]})",
    '({...'+valid+",exportHtml:'Different synthetic value'})",
  ]) {
    await paste(page, '<p>Synthetic</p>', 'reply', reply);
    await denied(page, 'worker-response-invalid');
  }
  assert.equal(await page.evaluate('r1.sinks'), 0);
  await page.evaluate('r1.measuring = false');
  record('malformed replies fail closed before DOM construction', { replies: 8, domConstructionCalls: 0 });

  await paste(page, '<p a=x A=y>Duplicate</p>');
  await denied(page, 'ambiguous-duplicate-attribute');
  await paste(page, '<p>Recovered</p>');
  assert.equal((await decision(page, 'HTML admitted'))[1], 'Recovered');
  record('actual worker refusal and valid recovery');

  for (const [mode, reason] of [['allocation-failure', 'worker-unavailable'], ['constructor-failure', 'worker-unavailable'],
    ['post-failure', 'worker-unavailable'], ['error', 'parser-worker'], ['messageerror', 'parser-worker'], ['timeout', 'parser-deadline']]) {
    await paste(page, '<p>Synthetic</p>', mode);
    await denied(page, reason);
  }
  record('setup, allocation, post, error, messageerror and actual timer cleanup', { simulatedWorkerFailures: 6 });

  await paste(page, '<p>Old reset</p>', 'held');
  await page.evaluate("document.getElementById('reset').click(); r1.stale({ data:" + valid + ' }); delete r1.stale');
  assert.deepEqual(await fields(page), ['No HTML submitted for inspection.', '', '', '']);
  await paste(page, '<p>Old replacement</p>', 'held');
  await paste(page, '<p>New replacement</p>');
  await page.evaluate('r1.stale({ data:' + valid + ' }); delete r1.stale');
  assert.equal((await decision(page, 'HTML admitted'))[1], 'New replacement');
  record('stale callbacks after reset and replacement', { simulatedStaleSources: 2 });

  await page.evaluate("r1.equality = Node.prototype.isEqualNode; Node.prototype.isEqualNode = () => { throw new Error('Synthetic preparation failure'); }");
  await paste(page, '<p>Prepare</p>');
  await denied(page, 'secondary-check');
  await page.evaluate("Node.prototype.isEqualNode = r1.equality; delete r1.equality");
  await page.evaluate(`(() => {
    const target = document.getElementById('admission-state');
    const original = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent');
    Object.defineProperty(target, 'textContent', { configurable: true,
      get() { return original.get.call(this); },
      set(value) {
        if (value.startsWith('HTML admitted')) throw new Error('Synthetic publication failure');
        original.set.call(this, value);
      },
    });
  })()`);
  await paste(page, '<p>Publish</p>');
  await denied(page, 'publication-error');
  await page.evaluate("delete document.getElementById('admission-state').textContent");
  record('preparation and final publication exceptions roll back all derived state', { injectedFailures: 2 });

  for (let i = 0; i < 8; i++) {
    await paste(page, '<p>Repeat ' + i + '</p>');
    assert.equal((await decision(page, 'HTML admitted'))[1], 'Repeat ' + i);
    assert.equal(await page.evaluate('r1.active.size'), 0);
  }
  record('ordinary lifecycle, authored bytes, raw data-only delivery, released handlers and no unintended resources',
    await lifecycle(page, 1));

  const offline = await open({ offline: true });
  assert.equal(await offline.evaluate('navigator.onLine'), false);
  await paste(offline, '<p style="color:red">Offline</p><img src="file:///synthetic-r1"><template><cite>Hidden</cite></template>');
  const result = await decision(offline, 'HTML admitted');
  assert.match(result[2], /Export withheld/);
  assert.equal(result[1], 'Offline');
  record('fresh offline direct file checks admission and worker disposal', await lifecycle(offline, 0));
}

try {
  if (!probeMode) {
    await ordinaryAndOfflineChecks();
    // Keep the deliberate connection denial in its own browser profile.
    await browser.close();
    browser = null;
    browser = await startBrowser(binaries[channel]);
  }
  await connectionProbe();
  console.log(JSON.stringify({ channel, completedChecks: checks }));
} finally {
  await browser?.close();
}
