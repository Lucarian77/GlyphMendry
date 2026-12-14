import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { admitHtml } from '../app/rich-policy/admission.mjs';
import { policyIdentity } from '../app/rich-policy/styles.mjs';
const workerReply = result => ({ policy: policyIdentity, result });
import { align, clipboardFragment } from '../prototype/phase-2c/alignment.mjs';
import { longPlain, longRich } from '../tests/fixtures/phase4a-r2.mjs';
import { mixedFormatting, nestedList, unchangedProtected } from '../tests/fixtures/phase4a-r3.mjs';
import { startBrowser } from './phase2a-local-browser.mjs';

const channels = {
  chrome: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  edge: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
};
const channel = process.argv[2];
assert(Object.hasOwn(channels, channel), 'Specify chrome or edge');
const app = new URL('../dist/app/index.html', import.meta.url);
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
  const schedule = window.setTimeout.bind(window);
  // Only this isolated test mode keeps the verified worker alive for the probe.
  window.setTimeout = (callback, ms, ...args) =>
    schedule(callback, gm.mode === 'native-held' && ms === 2000 ? 15000 : ms, ...args);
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
    if (!event.isTrusted) return;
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
      this.entry = { url: String(url), native: gm.mode === 'native' || gm.mode === 'native-held',
        cleared: false, terminated: 0, stringInput: false };
      gm.workers.push(this.entry);
      this.mode = gm.mode;
      if (this.entry.native) this.native = new NativeWorker(url);
    }
    set onmessage(value) {
      this.handler = value;
      if (this.native) this.native.onmessage = value && this.mode === 'native-held' ? event => {
        if (Array.isArray(event.data)) gm.workerDenial = event.data;
        else if (event.data?.result?.status === 'admitted') gm.workerReady = true;
      } : value && (event => {
        if (gm.afterAdmission) {
          gm.mode = gm.afterAdmission;
          gm.afterAdmission = null;
        }
        value(event);
      });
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
async function open(url, { offline = false, workers = true, workerProbe } = {}) {
  const page = await browser.tab({ workers, workerProbe });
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


const expectedOffsets = [5, 2319, 4631, 4698];
const expectedLong = [...longPlain].map((unit, offset) => expectedOffsets.includes(offset) ? ' ' : unit).join('');
const owner = 'The calmest\u00a0oak stood beside the\u00a0garden path during the quiet morning near the rivers.';
const denseBody = 'a\u00a0b '.repeat(240);
const tail = '\r\n`a\u00a0b`\r\na\u200bb';
const evidencePath = process.env.GM_UX_EVIDENCE;
const save = (name, value) => {
  if (evidencePath) writeFileSync(evidencePath + '/' + channel + '-' + name, value);
};
if (evidencePath) mkdirSync(evidencePath, { recursive: true });
const hidden = (page, id) => page.evaluate('document.getElementById(' + JSON.stringify(id) + ').hidden');

async function seed(page, plain, html = null) {
  await focus(page);
  await page.evaluate(`(() => {
    document.getElementById('ux-source')?.remove();
    const button = document.createElement('button');
    button.id = 'ux-source';
    button.textContent = 'Copy synthetic clipboard fixture';
    const label = document.getElementById('fixture-status');
    label.before(button);
    button.addEventListener('click', async event => {
      if (!event.isTrusted) return;
      label.textContent = 'Copying fixture';
      const plain = ${JSON.stringify(plain)}, html = ${JSON.stringify(html)};
      if (html === null) await navigator.clipboard.writeText(plain);
      else await navigator.clipboard.write([new ClipboardItem({
        'text/plain': new Blob([plain], {type:'text/plain'}), 'text/html': new Blob([html], {type:'text/html'})
      })]);
      label.textContent = 'Synthetic fixture copied';
    });
  })()`);
  await click(page, '#ux-source');
  await status(page, 'fixture-status', /^Synthetic fixture copied$/);
}

async function cleanText(page) {
  await click(page, '#clean');
  await status(page, 'result-empty', /^Cleanup complete/);
}

async function noCleaned(page) {
  assert.notEqual(await txt(page, 'copy-output'), 'Copy cleaned text');
  assert(!Number(await txt(page, 'metric-corrected')));
  if (await txt(page,'result-readable') || await txt(page,'result-preview')) {
    const plainOnlyInFormattedView = await page.evaluate(`
      document.getElementById('view-formatted').getAttribute('aria-selected') === 'true' &&
      !document.getElementById('result-plain').hidden
    `);
    assert.equal(await txt(page,'result-caption'),
      plainOnlyInFormattedView ? 'Unchanged text — Plain-text output only' : 'Unchanged');
  }
}

async function receive(page, target, expected, types) {
  await click(page, '#copy-output');
  await status(page, 'copy-status', /text copied/);
  const captured = await nativePaste(target, '#destination');
  assert.deepEqual(captured.types, types);
  assert.equal(captured.plain, expected);
  await focus(page);
  return captured;
}

async function shot(page, name, narrow = false) {
  if (!evidencePath) return;
  await page.call('Emulation.setDeviceMetricsOverride', { width:narrow ? 320 : 1440, height:narrow ? 980 : 1030, deviceScaleFactor:1, mobile:false });
  await page.evaluate(name === 'visualization' ? "document.getElementById('visualization').scrollIntoView({block:'start'})" : 'window.scrollTo(0,0)');
  await delay(60);
  const { data } = await page.call('Page.captureScreenshot', { format:'png', captureBeyondViewport:false });
  save(name+'.png',Buffer.from(data,'base64'));
}

try {
  const page = await open(app);
  const destination = await open(fixture, { workers:false });
  await focus(page);
  assert.deepEqual(await page.evaluate('[location.protocol,isSecureContext,Boolean(trustedTypes),navigator.onLine]'), ['file:',true,true,true]);
  assert(await page.evaluate(`(() => {
    const forbidden=['advanced','profile','prose-proposal','apply-group','coverage','start','end','finding-search','finding-filter','copy-options','focus-intake','attest','scan','apply'];
    return forbidden.every(id=>!document.getElementById(id)) && document.querySelectorAll('.metrics dt').length===3;
  })()`));
  assert(await disabled(page,'clean') && await hidden(page,'copy-output'));
  record('UX direct file, exact app hash, simplified and no latent advanced controls',{appSha256:digest(app), fixtureSha256:digest(fixture),browser:browser.version.product});
  await shot(page,'empty');

  await page.evaluate(`(() => {
    gmC.reads=0;
    const data = { types:['Files'], getData(){gmC.reads++;} };
    const fake = new Event('paste',{cancelable:true}); Object.defineProperty(fake,'clipboardData',{value:data});
    document.getElementById('intake').dispatchEvent(fake);
    gmC.submitSimulated({isTrusted:true, preventDefault(){}, clipboardData:data});
    gmC.drop = new Event('drop',{cancelable:true}); document.dispatchEvent(gmC.drop);
  })()`);
  assert.deepEqual(await page.evaluate('[gmC.reads,gmC.drop.defaultPrevented]'),[0,true]);
  assert.match(await txt(page,'capture-status'),/Paste refused/);
  await simulate(page,'x'.repeat(2097153),null);
  assert.match(await txt(page,'capture-status'),/clipboard limit/);
  assert(await disabled(page,'clean'));
  record('UX untrusted paste and file-only capture are ignored; drop and oversized capture refused');

  for (const [id, input, expected, found, applied] of [
    ['owner-86',owner,owner.replaceAll('\u00a0',' '),2,2],
    ['dense-240',denseBody+tail,denseBody.replaceAll('\u00a0',' ')+tail,242,240],
    ['full-4762',longPlain,expectedLong,6,4],
  ]) {
    await seed(destination,input);
    const original = await nativePaste(page,'#intake');
    assert.deepEqual(original.types,['text/plain']);
    assert.equal(original.plain,input);
    assert.equal(await txt(page,'metric-findings'),String(found));
    assert.equal(await txt(page,'metric-corrected'),'0');
    assert.equal(await txt(page,'metric-preserved'),String(found));
    await noCleaned(page);
    assert.match(await txt(page,'cleanup-scope'),/entire paste.*outside the preview/);
    if (id==='full-4762') await shot(page,'captured');
    if (id==='dense-240') {
      await click(page,'#visualization > summary');
      await until(()=>page.evaluate("document.querySelectorAll('#findings li').length===50"),'first findings page');
      await click(page,'#finding-next');
      assert.match(await txt(page,'page-status'),/51–100/);
    }
    await cleanText(page);
    assert.equal(await txt(page,'metric-corrected'),String(applied));
    assert.equal(await txt(page,'metric-preserved'),String(found-applied));
    assert(await hidden(page,'clean'));
    await page.evaluate("document.getElementById('clean').click()");
    assert.equal(await txt(page,'metric-corrected'),String(applied));
    if (id==='full-4762') {
      await shot(page,'successful');
      await click(page,'#visualization > summary');
      await click(page,'#show-invisible');
      await click(page,'#show-changes');
      assert(await page.evaluate("document.querySelector('#original-readable mark').textContent==='[NBSP]' && document.querySelector('#result-readable mark').textContent==='[SPACE]'"));
      await status(page,'findings',/Corrected.*Preserved/s);
      await shot(page,'visualization');
    }
    const received = await receive(page,destination,expected,['text/plain']);
    assert.equal(received.plain.length,input.length);
    save(id+'-receiver.json',JSON.stringify(received,null,2)+'\n');
    save(id+'-original.json',JSON.stringify(original,null,2)+'\n');
    save(id+'-expected.txt',expected);
    await click(page,'#reset');
    const repaste = await nativePaste(page,'#intake');
    assert.equal(repaste.plain,expected);
    assert.equal(await txt(page,'metric-findings'),String(found-applied));
    await noCleaned(page);
    record('UX native one-action exact '+id+' copy and repaste',{units:input.length,found,applied,preserved:found-applied,
      originalSha256:createHash('sha256').update(original.plain).digest('hex'),receiverSha256:createHash('sha256').update(received.plain).digest('hex')});
  }

  await simulate(page,'Ordinary synthetic text.',null);
  assert.match(await txt(page,'result-empty'),/No targeted Unicode characters detected/);
  assert(await disabled(page,'clean'));
  await shot(page,'no-findings');
  await receive(page,destination,'Ordinary synthetic text.',['text/plain']);
  await simulate(page,'a\u200bb\r\nconst x\u00a0y\r\nCitation: a\u00a0b',null);
  assert.match(await txt(page,'result-empty'),/No supported changes/);
  assert.equal(await txt(page,'metric-preserved'),'3');
  assert(await disabled(page,'clean'));
  record('UX zero and protected-only findings have truthful status and unchanged output');

  await simulate(page,'a\u00a0b',null);
  await page.evaluate("gmC.savedScope=document.getElementById('cleanup-scope').textContent;gmC.oldClean=document.getElementById('clean');gmC.oldClean.click()");
  await noCleaned(page);
  for (const mutation of [
    "document.getElementById('cleanup-scope').hidden=true",
    "document.getElementById('cleanup-scope').textContent='Changed scope'",
  ]) {
    await page.evaluate(mutation);
    await click(page,'#clean');
    await noCleaned(page);
    await page.evaluate("(()=>{const e=document.getElementById('cleanup-scope');e.hidden=false;e.textContent=gmC.savedScope;})()");
  }
  await page.evaluate("document.getElementById('clean').setAttribute('aria-hidden','true')");
  await click(page,'#clean');
  await noCleaned(page);
  await page.evaluate("document.getElementById('clean').removeAttribute('aria-hidden')");
  await simulate(page,'a\u00a0b',null);
  await page.evaluate("gmC.oldClean.hidden=false;document.querySelector('main').append(gmC.oldClean);gmC.oldClean.id='stale-clean'");
  await click(page,'#stale-clean');
  await page.evaluate("gmC.oldClean.remove();delete gmC.oldClean");
  await noCleaned(page);
  await cleanText(page);
  await click(page,'#restore');
  assert.equal(await txt(page,'original-readable'),'a\u00a0b');
  await noCleaned(page);
  assert.equal(await txt(page,'metric-corrected'),'0');
  record('UX untrusted, hidden or altered scope and stale button cannot approve; restore revokes result');

  const visualSource = '😀 a\u00a0b\r\nc\td \u200b\u202e\ud800';
  await simulate(page,visualSource,null);
  await click(page,'#visualization > summary');
  await click(page,'#show-invisible');
  assert.equal(await txt(page,'original-readable'),'😀·a[NBSP]b[CRLF]\nc[TAB]d·[ZERO WIDTH SPACE U+200B][RIGHT-TO-LEFT OVERRIDE U+202E][U+D800]');
  assert(await disabled(page,'clean') && await hidden(page,'copy-output'));
  assert.equal(await page.evaluate("document.querySelectorAll('#original-readable > *').length"),0);
  await noCleaned(page);
  await simulate(page,'a\u00a0b '.repeat(10001),null);
  assert.equal(await txt(page,'metric-findings'),'10000+');
  assert.equal(await txt(page,'metric-preserved'),'10000+');
  assert(await disabled(page,'clean'));
  await click(page,'#visualization > summary');
  await until(()=>page.evaluate("document.querySelectorAll('#findings li').length===50"),'bounded incomplete findings');
  record('UX bounded read-only visualization, malformed Unicode, exact CRLF and lower-bound incomplete metrics');

  const protectedText = 'a\u00a0b\r\n~~~\r\ninside a\u00a0b\r\n~~~\r\nlet c\u00a0d\r\nFormula e\u00a0f + g\r\nCitation: h\u00a0i';
  await simulate(page,protectedText,null);
  await cleanText(page);
  assert.equal(await txt(page,'result-readable'),protectedText.replace('\u00a0',' '));
  assert.equal(await txt(page,'metric-preserved'),'4');
  await simulate(page,'`x`\r\n'.repeat(9999)+'a\u00a0b',null);
  assert.match(await txt(page,'result-empty'),/context limit/);
  assert(await disabled(page,'clean'));
  record('UX full-source code and citation guards and combined context budget');

  for (const [plain,html] of [
    ['a\u00a0b','<p>a b</p>'], ['a\u00a0b','<p style="mso-margin-top-alt:auto;color:blue">a\u00a0b</p>'],
    ['• a\u00a0b','<ul><li>a\u00a0b</li></ul>'], ['a\u00a0b','<p id="x" id="y">a\u00a0b</p>'],
    ['a\u00a0b','<p>\ud800</p>'], ['a\u00a0b',''], ['a\u00a0b','<!--'+'é'.repeat(1024*1024)+'-->'],
    ['a\u00a0b','<p>a\u00a0b</p><template><cite>Synthetic attribution</cite></template>'],
  ]) {
    await simulate(page,plain,html);
    await status(page,'format-status',/Formatted cleanup is unavailable/);
    await noCleaned(page);
    assert(await disabled(page,'clean'));
    assert.equal(await txt(page,'copy-output'),'Copy original as plain text');
    assert.match(await txt(page,'copy-format'),/Formatting will be omitted/);
  }
  await shot(page,'rich-refusal');
  await receive(page,destination,'a\u00a0b',['text/plain']);
  await simulate(page,null,'<p>a\u00a0b</p>');
  await status(page,'format-status',/unavailable/);
  assert(await hidden(page,'copy-output'));
  record('UX unsafe, malformed, lossy or mismatched rich input preserves explicit original plain fallback only');

  for (const [fixtureId,styleProperty,styleValue] of [['fixture-one','fontSize','18px'],['fixture-two','color','rgb(0, 0, 255)']]) {
    await focus(destination);
    await click(destination,'#'+fixtureId);
    await status(destination,'fixture-status',/^Synthetic fixture copied/);
    const styled = await nativePaste(page,'#intake');
    await status(page,'format-status',/Formatting is available/);
    await cleanText(page);
    assert.equal(await page.evaluate(`getComputedStyle(document.querySelector('#result-preview').firstElementChild)[${JSON.stringify(styleProperty)}]`),styleValue);
    const styledReceived = await receive(page,destination,styled.plain.replaceAll('\u00a0',' '),['text/plain','text/html']);
    assert.equal(admitHtml(clipboardFragment(styledReceived.html)).exportHtml,admitHtml(clipboardFragment(styled.html)).exportHtml.replaceAll('\u00a0',' '));
    record('UX native styled clipboard round trip '+fixtureId,{rawSource:styled,rawDestination:styledReceived});
  }

  await seed(destination,'Synthetic notes.','<p><b>Synthetic notes.</b></p>');
  await nativePaste(page,'#intake');
  await status(page,'format-status',/Original formatting verified for copy/);
  assert(await disabled(page,'clean'));
  assert.equal(await txt(page,'copy-output'),'Copy unchanged text');
  const unchangedZero = await receive(page,destination,'Synthetic notes.',['text/plain','text/html']);
  assert.equal(admitHtml(clipboardFragment(unchangedZero.html)).exportHtml,'<p><b>Synthetic notes.</b></p>');
  assert.equal(await txt(page,'result-caption'),'Unchanged');
  await shot(page,'unchanged-formatted');
  record('R3 supported rich input with no findings has separately validated unchanged dual output',{rawDestination:unchangedZero});

  async function richCase(id, input, expectedPlain, expectedHtml, edits) {
    await seed(destination,input.plain,input.html);
    const source = await nativePaste(page,'#intake');
    assert.deepEqual(source.types,['text/plain','text/html']);
    assert.equal(source.plain,input.plain);
    if (edits) {
      await status(page,'format-status',/Formatting is available for supported cleanup/);
      await cleanText(page);
    } else {
      await status(page,'format-status',/Original formatting verified for copy/);
      assert.equal(await txt(page,'copy-output'),'Copy unchanged text');
      assert.equal(await txt(page,'result-caption'),'Unchanged');
      assert(await disabled(page,'clean'));
    }
    assert.equal(await txt(page,'metric-corrected'),String(edits));
    const dest = await receive(page,destination,expectedPlain,['text/plain','text/html']);
    const admittedSource = admitHtml(clipboardFragment(source.html));
    const admittedDest = admitHtml(clipboardFragment(dest.html));
    assert.deepEqual(admittedDest.issues,admittedSource.issues);
    assert.equal(admittedDest.discardedTextUnits,0);
    assert.equal(admittedSource.discardedTextUnits,0);
    assert.equal(admittedDest.exportWithheld,null);
    assert.equal(admittedSource.exportWithheld,null);
    assert.equal(admittedDest.exportHtml,expectedHtml);
    assert.deepEqual(admittedDest.nodes,admitHtml(expectedHtml).nodes);
    save(id+'-pairs.json',JSON.stringify({source,destination:dest,admittedSource,admittedDest},null,2)+'\n');
    record('R3 exact native formatted round trip '+id,{units:dest.plain.length,edits,transport:'trusted synthetic ClipboardItem then native paste'});
    return source;
  }

  await richCase('protected-unchanged',unchangedProtected,unchangedProtected.plain,unchangedProtected.html,0);
  const equivalentSource = await richCase('css-separators-changed',mixedFormatting,mixedFormatting.plain.replaceAll('\u00a0',' '),mixedFormatting.canonical.replaceAll('\u00a0',' '),2);
  assert.equal(align(equivalentSource,admitHtml(clipboardFragment(equivalentSource.html))).reason,'unverified-source-equivalence');
  await shot(page,'changed-formatted');
  await click(page,'#restore');
  await status(page,'format-status',/Original formatting verified for copy/);
  const restoredCapture = await receive(page,destination,mixedFormatting.plain,['text/plain','text/html']);
  assert.equal(admitHtml(clipboardFragment(restoredCapture.html)).exportHtml,mixedFormatting.canonical);
  assert.equal(await txt(page,'result-caption'),'Unchanged');
  assert.equal(await txt(page,'metric-corrected'),'0');
  record('R3 restore revalidates original formatted output without retaining edits');

  const cssUnchanged = {plain:'Styled notes.',html:'<p style="color :blue ; background-color :yellow;">Styled notes.</p>'};
  await richCase('css-separators-unchanged',cssUnchanged,cssUnchanged.plain,'<p style="color: blue; background-color: yellow">Styled notes.</p>',0);
  await richCase('marker-free-nested-changed',nestedList,nestedList.resultPlain,nestedList.resultHtml,3);
  await richCase('marker-free-nested-unchanged',{plain:nestedList.resultPlain,html:nestedList.resultHtml},nestedList.resultPlain,nestedList.resultHtml,0);

  const browserStyles = 'display: inline !important; float: none; word-spacing: 0px; text-decoration-color: initial';
  const browserStyled = {
    plain: 'Read a\u00a0b and c\u00a0d.',
    html: `<p><span style="${browserStyles};">Read a\u00a0b and <cite>c\u00a0d.</cite></span></p>`,
  };
  const cleanedBrowserStyled = browserStyled.html.replace('a\u00a0b','a b').replace('initial;','initial');
  await richCase('r3-r1-browser-css-cleaned',browserStyled,browserStyled.plain.replace('a\u00a0b','a b'),cleanedBrowserStyled,1);
  assert(await page.evaluate(`(() => {
    const span = document.querySelector('#result-preview span');
    return span.style.getPropertyValue('display') === 'inline' &&
      span.style.getPropertyPriority('display') === 'important' &&
      span.style.getPropertyValue('float') === 'none' &&
      span.style.getPropertyValue('word-spacing') === '0px' &&
      span.style.getPropertyValue('text-decoration-color') === 'initial' &&
      span.querySelector('cite').textContent === 'c\u00a0d.';
  })()`));
  await shot(page,'r3-r1-cleaned-typed-css');

  for (const style of ['display: none !important','float: left','text-transform: uppercase',
    'word-spacing: 1px','color: blue !important','background-image: url(https://fixture.invalid/)']) {
    await simulate(page,'Read synthetic attribution.',`<span style="${style}">Read <cite>synthetic attribution</cite>.</span>`);
    await status(page,'format-status',/Formatted cleanup is unavailable/);
    assert.equal(await txt(page,'result-caption'),'Unchanged text — Plain-text output only');
    assert.equal(await txt(page,'copy-output'),'Copy original as plain text');
    assert.equal(await txt(page,'copy-format'),'Plain text only. Formatting will be omitted.');
    assert.equal(await txt(page,'metric-corrected'),'0');
  }
  await receive(page,destination,'Read synthetic attribution.',['text/plain']);
  await shot(page,'r3-r1-hostile-style-plain-fallback');
  record('R3-R1 bounded CSS, concealment, resource and priority refusals preserve exact explicit plain fallback');

  await simulate(page,'• Entry','<ul><li>Entry</li></ul>');
  await status(page,'format-status',/could not be matched/);
  await noCleaned(page);
  assert.equal(await txt(page,'copy-output'),'Copy original as plain text');
  await receive(page,destination,'• Entry',['text/plain']);
  record('R3 marker-bearing mismatch remains an explicit native plain-only fallback');

  await seed(destination,longRich.plain,longRich.html);
  const offline = await open(app,{offline:true});
  assert.equal(await offline.evaluate('navigator.onLine'),false);
  const nativeRich = await nativePaste(offline,'#intake');
  assert.deepEqual(nativeRich.types,['text/plain','text/html']);
  await status(offline,'format-status',/Formatting is available/);
  await cleanText(offline);
  assert.equal(await txt(offline,'metric-corrected'),'2');
  assert(await offline.evaluate("!!document.querySelector('#result-preview strong') && !!document.querySelector('#result-preview em') && !!document.querySelector('#result-preview cite a:not([href])')"));
  await click(offline,'#view-formatted');
  await offline.call('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});
  assert(await offline.evaluate("document.activeElement.id==='view-plain' && !document.getElementById('result-plain').hidden"));
  await click(offline,'#visualization > summary');
  await click(offline,'#show-invisible');
  const richReceived = await receive(offline,destination,longRich.plain.replaceAll('\u00a0',' '),['text/plain','text/html']);
  const before = admitHtml(clipboardFragment(nativeRich.html));
  const after = admitHtml(clipboardFragment(richReceived.html));
  assert.equal(after.exportHtml,before.exportHtml.replaceAll('\u00a0',' '));
  assert.deepEqual(after.issues,before.issues);
  assert.equal(after.exportWithheld,null);
  save('rich-source.json',JSON.stringify(nativeRich,null,2)+'\n');
  save('rich-receiver.json',JSON.stringify(richReceived,null,2)+'\n');
  record('UX offline native long rich exact dual flavors, provenance, independent reparse and preview-independent bytes');

  await seed(destination,unchangedProtected.plain,unchangedProtected.html);
  const offlineOriginal = await nativePaste(offline,'#intake');
  await status(offline,'format-status',/Original formatting verified for copy/);
  const offlineUnchanged = await receive(offline,destination,unchangedProtected.plain,['text/plain','text/html']);
  assert.equal(admitHtml(clipboardFragment(offlineUnchanged.html)).exportHtml,unchangedProtected.html);
  save('offline-unchanged-pairs.json',JSON.stringify({source:offlineOriginal,destination:offlineUnchanged},null,2)+'\n');
  await seed(destination,'a\u00a0b');
  const offlinePlain = await nativePaste(offline,'#intake');
  assert.deepEqual(offlinePlain.types,['text/plain']);
  await cleanText(offline);
  await receive(offline,destination,'a b',['text/plain']);
  await click(offline,'#reset');
  assert.equal((await nativePaste(offline,'#intake')).plain,'a b');
  await receive(offline,destination,'a b',['text/plain']);
  record('R3 offline native unchanged formatted, cleaned plain and unchanged plain copy');

  await focus(page);
  await simulate(page,'a\u00a0b','<p><b>a\u00a0b</b></p>');
  await status(page,'format-status',/Formatting is available/);
  await cleanText(page);
  await browser.send('Browser.setPermission',{permission:{name:'clipboard-write'},setting:'denied'});
  try {
    await click(page,'#copy-output');
    await status(page,'copy-status',/denied/);
  } finally {
    await browser.send('Browser.resetPermissions');
  }
  await page.evaluate("gmC.supports=ClipboardItem.supports;ClipboardItem.supports=()=>false");
  await click(page,'#copy-output');
  await status(page,'copy-status',/cannot write both/);
  await page.evaluate('ClipboardItem.supports=gmC.supports;delete gmC.supports');
  await page.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined})");
  await click(page,'#copy-output');
  await status(page,'copy-status',/unavailable/);
  await page.evaluate('delete navigator.clipboard');
  await page.evaluate("gmC.plainWrites=0;Object.defineProperty(navigator,'clipboard',{configurable:true,value:{write(){return Promise.reject(new DOMException('Synthetic denial','NotAllowedError'));},writeText(){gmC.plainWrites++;}}})");
  await click(page,'#copy-output');
  await status(page,'copy-status',/denied/);
  assert.equal(await page.evaluate('gmC.plainWrites'),0);
  assert(await hidden(page,'manual'));
  await click(page,'#select-manual');
  assert.equal(await page.evaluate("document.getElementById('manual-text').value"),'a b');
  await page.evaluate('delete navigator.clipboard');
  await simulate(page,'a\u00a0b',null);
  assert(await hidden(page,'fallback'));
  assert.equal(await page.evaluate("document.getElementById('manual-text').value"),'');
  record('UX native denied rich copy and simulated MIME/API loss offer current manual fallback with no automatic downgrade',{actualPermissionDenial:true, simulatedCapabilities:true});

  await cleanText(page);
  await page.evaluate(`(() => {
    gmC.writes=0;
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText(){gmC.writes++;return new Promise(resolve=>gmC.settle=resolve);}}});
  })()`);
  await click(page,'#copy-output');
  assert(!await hidden(page,'write-pending'));
  await click(page,'#restore');
  assert(await disabled(page,'copy-output') && await disabled(page,'clean'));
  await simulate(page,'a\u00a0b',null);
  assert(await disabled(page,'copy-output') && await disabled(page,'clean'));
  await click(page,'#reset');
  await page.evaluate('gmC.settle();delete navigator.clipboard');
  await until(()=>hidden(page,'write-pending'),'old clipboard settles');
  assert.equal(await txt(page,'copy-status'),'');
  assert.equal(await page.evaluate('gmC.writes'),1);
  record('UX single pending write across restore, identical replacement and reset',{simulatedTiming:true});

  const source = '<p>a\u00a0b</p>';
  await simulate(page,'a\u00a0b',source,'held');
  await click(page,'#reset');
  await page.evaluate(`gmC.stale({data:${JSON.stringify(workerReply(admitHtml(source)))}});delete gmC.stale`);
  assert.equal(await txt(page,'original-preview'),'');
  for (const [mode,payload] of [['reply',null],['reply',workerReply({...admitHtml(source),issues:null})],
    ['reply',admitHtml(source)],['reply',{policy:'foreign-policy',result:admitHtml(source)}],['error',null]]) {
    await simulate(page,'a\u00a0b',source,mode,payload);
    await status(page,'format-status',/unavailable/);
    assert.equal(await txt(page,'original-preview'),'');
    await noCleaned(page);
  }
  record('UX stale original worker, null and malformed responses fail closed',{simulatedResponses:true});

  for (const action of ['cancel-clean','restore','reset','identical']) {
    await simulate(page,'a\u00a0b',source);
    await status(page,'format-status',/Formatting is available/);
    await page.evaluate("gmC.mode='held'");
    await click(page,'#clean');
    assert(await hidden(page,'copy-output'));
    await page.evaluate("gmC.oldTransform=gmC.stale;gmC.mode='native'");
    if (action==='identical') {
      await simulate(page,'a\u00a0b',source);
      await status(page,'format-status',/Formatting is available/);
    } else await click(page,'#'+action);
    await page.evaluate(`gmC.oldTransform({data:${JSON.stringify(workerReply(admitHtml('<p>a b</p>')))}}); delete gmC.oldTransform;delete gmC.stale`);
    await noCleaned(page);
  }
  record('UX cancel, restore, reset and identical replacement revoke held transformed HTML',{simulatedTiming:true});

  for (const kind of ['foreign','malformed','secondary']) {
    await simulate(page,'a\u00a0b',source);
    await status(page,'format-status',/Formatting is available/);
    if (kind==='secondary') await page.evaluate("gmC.equal=Node.prototype.isEqualNode;Node.prototype.isEqualNode=()=>false");
    else await page.evaluate(`gmC.mode='reply';gmC.payload=${JSON.stringify(kind==='foreign'?workerReply(admitHtml('<em>a b</em>')):null)}`);
    await click(page,'#clean');
    await status(page,'result-empty',/could not be verified/);
    if (kind==='secondary') await page.evaluate("Node.prototype.isEqualNode=gmC.equal;delete gmC.equal");
    await noCleaned(page);
  }
  record('UX foreign or malformed transformation and secondary verification failure withhold cleaned output',{simulatedResponses:true});

  const unchangedMarkup = '<p><b>Ordinary notes.</b></p>';
  for (const action of ['restore','reset','identical']) {
    await page.evaluate("gmC.afterAdmission='held'");
    await simulate(page,'Ordinary notes.',unchangedMarkup);
    await status(page,'result-empty',/Verifying unchanged formatting/);
    assert(await hidden(page,'copy-output'));
    await page.evaluate("gmC.oldUnchanged=gmC.stale;gmC.mode='native'");
    if (action==='identical') await simulate(page,'Ordinary notes.',unchangedMarkup);
    else await click(page,'#'+action);
    await page.evaluate(`gmC.oldUnchanged({data:${JSON.stringify(workerReply(admitHtml('<p>Foreign verified-looking response</p>')))}});delete gmC.oldUnchanged;delete gmC.stale`);
    if (action==='reset') assert(await hidden(page,'copy-output'));
    else {
      await status(page,'format-status',/Original formatting verified/);
      assert.equal(await txt(page,'result-preview'),'Ordinary notes.');
    }
  }
  for (const payload of [null,workerReply(admitHtml('<p>Foreign model</p>'))]) {
    await page.evaluate("gmC.afterAdmission='reply'");
    await simulate(page,'Ordinary notes.',unchangedMarkup,'native',payload);
    await status(page,'format-status',/Formatted output is unavailable/);
    assert.equal(await txt(page,'copy-output'),'Copy original as plain text');
    assert.equal(await txt(page,'result-preview'),'');
    assert.equal(await txt(page,'result-readable'),'Ordinary notes.');
  }
  record('R3 stale, malformed and foreign unchanged validation cannot publish formatted output',{simulatedResponses:true});

  await simulate(page,'Ordinary notes.',unchangedMarkup);
  await status(page,'format-status',/Original formatting verified/);
  await page.evaluate(`(() => {
    gmC.r3Writes=0;gmC.r3Plain=0;
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{write(){gmC.r3Writes++;return new Promise(resolve=>gmC.r3Settle=resolve);},writeText(){gmC.r3Plain++;}}});
  })()`);
  await click(page,'#copy-output');
  await simulate(page,'Ordinary notes.',unchangedMarkup);
  await status(page,'format-status',/Original formatting verified/);
  assert(await disabled(page,'copy-output'));
  await click(page,'#restore');
  await status(page,'format-status',/Original formatting verified/);
  assert(await disabled(page,'copy-output'));
  await page.evaluate('gmC.r3Settle();delete navigator.clipboard');
  await until(()=>hidden(page,'write-pending'),'old unchanged write settles');
  assert.equal(await txt(page,'copy-status'),'');
  assert.deepEqual(await page.evaluate('[gmC.r3Writes,gmC.r3Plain]'),[1,0]);
  record('R3 one unchanged-rich write locks through fresh unchanged validation and restore',{simulatedTiming:true});

  record('UX ordinary and offline worker identity and resource isolation',{
    ordinary:await network(page,app),offline:await network(offline,app),destination:await network(destination,fixture),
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
  let probeScheduled = false;
  const probe = await open(app, { workerProbe: async call => {
    await until(() => probe.evaluate('gmC.workerReady === true'), 'authored worker readiness');
    await call('Runtime.enable');
    const reply = await call('Runtime.evaluate', {
      expression: `(() => {
        const directive = new Promise(resolve => {
          const timer = setTimeout(() => resolve(null), 700);
          self.addEventListener('securitypolicyviolation', event => {
            clearTimeout(timer); resolve(event.effectiveDirective);
          }, { once:true });
        });
        const denied = fetch('data:text/plain,GlyphMendry-local-control')
          .then(() => false, error => error.name === 'TypeError');
        void Promise.all([directive,denied]).then(values => self.postMessage(values));
        return 'probe scheduled';
      })()`,
      returnByValue: true,
    });
    assert.equal(reply.exceptionDetails, undefined);
    assert.equal(reply.result.value, 'probe scheduled');
    probeScheduled = true;
  } });
  await simulate(probe, 'a\u00a0b', '<p>a\u00a0b</p>', 'native-held');
  await until(() => {
    assert.deepEqual(probe.workers().monitorFailures, []);
    return probeScheduled && probe.events().some(event => event.method === 'Log.entryAdded' && event.params.entry.source === 'security');
  }, 'isolated worker connect-src log');
  assert.deepEqual(await until(() => probe.evaluate('gmC.workerDenial'), 'isolated worker fetch denial'), ['connect-src', true]);
  await click(probe, '#reset');
  assert(await probe.evaluate("gmC.created.length === 1 && gmC.created[0] === gmC.revoked[0] && gmC.workers[0].cleared && gmC.workers[0].terminated === 1"));
  record('isolated authored worker CSP denies local data fetch and disposes the owned Blob', { localDataOnly:true, diagnosticDeadlineExtended:true });
  console.log(JSON.stringify({ channel, completedChecks: passed }));
} finally {
  await browser.close();
}
