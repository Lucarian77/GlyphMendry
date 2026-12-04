import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';
import { startBrowser } from './phase2a-local-browser.mjs';

const artifact = new URL('../dist/phase-2b/index.html', import.meta.url);
const binaries = {
  edge: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  chrome: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
};
const channel = process.argv[2];
assert(Object.hasOwn(binaries, channel), 'Specify edge or chrome');
let passed = 0;
function record(check, evidence = {}) {
  passed++;
  console.log(JSON.stringify({ channel, check, outcome: 'pass', ...evidence }));
}
async function until(query, label) {
  for (let i = 0; i < 100; i++) {
    const value = await query();
    if (value) return value;
    await delay(40);
  }
  throw new Error(`Timed out: ${label}`);
}
const instrument = `(() => {
  const gm = { csp: [], ownedBlobs: [], pastes: [] };
  Object.defineProperty(window, 'gmTest', { value: gm });
  const create = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (...args) => {
    const url = create(...args); gm.ownedBlobs.push(url); return url;
  };
  addEventListener('securitypolicyviolation', e => gm.csp.push(e.effectiveDirective));
  document.addEventListener('paste', e => {
    const html = e.clipboardData?.getData('text/html') ?? '';
    gm.pastes.push({ trusted: e.isTrusted, types: [...(e.clipboardData?.types ?? [])],
      fixedOnly: html.includes('GlyphMendry sample') && !html.includes('Private synthetic source'),
      plainMarker: e.clipboardData?.getData('text/plain') === 'a\\u00a0b' });
  }, true);
})()`;

async function focus(page) {
  await page.call('Page.bringToFront');
  await until(() => page.evaluate('document.hasFocus()'), 'focused document');
}
async function navigate(page) {
  await page.call('Page.navigate', { url: artifact.href });
  await until(() => page.evaluate(`location.href === ${JSON.stringify(artifact.href)} && document.readyState==='complete'`), 'direct file loaded');
  await focus(page);
}
async function click(page, id, allowDisabled = false) {
  const [x, y, disabled] = await page.evaluate(`(() => {
    const e = document.getElementById(${JSON.stringify(id)});
    e.scrollIntoView({block:'nearest'}); const r=e.getBoundingClientRect();
    return [r.left+r.width/2,r.top+r.height/2,e.disabled === true];
  })()`);
  assert(allowDisabled || !disabled, `${id} was disabled`);
  for (const type of ['mousePressed', 'mouseReleased']) {
    await page.call('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  }
}
const text = (page, id) => page.evaluate(`document.getElementById(${JSON.stringify(id)}).textContent`);
async function pasteSimulated(page, plain, html) {
  await page.evaluate(`(() => {
    const entries = ${JSON.stringify({ plain, html })};
    const data = new DataTransfer();
    if (entries.plain !== null) data.setData('text/plain', entries.plain);
    if (entries.html !== null) data.setData('text/html', entries.html);
    document.getElementById('intake').dispatchEvent(new ClipboardEvent('paste',
      {clipboardData:data, bubbles:true, cancelable:true}));
  })()`);
}
async function decision(page, pattern) {
  return until(async () => {
    const status = await text(page, 'admission-state');
    return pattern.test(status) && status;
  }, String(pattern));
}
async function pasteNative(page) {
  await click(page, 'intake');
  await page.call('Input.dispatchKeyEvent', {
    type: 'rawKeyDown', key: 'Control', code: 'ControlLeft', windowsVirtualKeyCode: 17, modifiers: 2,
  });
  try {
    for (const type of ['rawKeyDown', 'keyUp']) await page.call('Input.dispatchKeyEvent', {
      type, key: 'v', code: 'KeyV', windowsVirtualKeyCode: 86, modifiers: 2,
    });
  } finally {
    await page.call('Input.dispatchKeyEvent', {
      type: 'keyUp', key: 'Control', code: 'ControlLeft', windowsVirtualKeyCode: 17,
    });
  }
  const captured = await page.evaluate('gmTest.pastes.at(-1)');
  assert(captured?.trusted);
  return captured;
}
function assertRequests(page, ownedBlobs, navigations) {
  const events = page.events();
  const monitor = page.workers();
  assert.deepEqual(monitor.monitorFailures, []);
  assert(monitor.count > 0);
  const loads = events.filter(event => event.method === 'Network.requestWillBeSent');
  const unexpected = loads.filter(({ params }) => params.request.url !== artifact.href ||
    params.type !== 'Document').filter(({ params }) => params.type !== 'Script' || !ownedBlobs.has(params.request.url));
  const blocked = events.filter(({ method, params }) => method === 'Network.loadingFailed' && params.blockedReason);
  const policyWarnings = events.filter(({ method, params }) => method === 'Log.entryAdded' && params.entry.source === 'security');
  const visited = events.filter(({ method }) => method === 'Page.frameNavigated');
  assert.equal(unexpected.length, 0, 'Unexpected resource attempts, including local file resources');
  assert.equal(blocked.length, 0, 'Blocked resource attempts');
  assert.equal(policyWarnings.length, 0, 'Page or worker security log entries');
  assert.equal(visited.length, navigations);
  assert(visited.every(({ params }) => params.frame.url === artifact.href));
  return { workersObserved: monitor.count, ownedWorkerUrls: ownedBlobs.size, unexpectedRequests: 0, blockedRequests: 0, securityLogEntries: 0, fileNavigations: visited.length };
}

const browser = await startBrowser(binaries[channel]);
try {
  const page = await browser.tab({ workers: true });
  await page.call('Page.addScriptToEvaluateOnNewDocument', { source: instrument });
  await navigate(page);
  const launch = await page.evaluate('[location.protocol, isSecureContext, !!window.trustedTypes, document.hasFocus(), navigator.onLine]');
  assert.deepEqual(launch, ['file:', true, true, true, true]);
  record('normal direct file with Trusted Types', {
    browser: browser.version.product, offline: false,
    sha256: createHash('sha256').update(readFileSync(artifact)).digest('hex'),
  });

  const supported = '<h2 style="font-family: Georgia; font-size:22px">Private synthetic source</h2>' +
    '<p data-disclosure="present" style="color:#c00; background-color:yellow">Disclosure <strong>visible</strong> ' +
    '<a data-citation="known" href="https://fixture.invalid/cite">[1]</a></p>' +
    '<ol start="2"><li>List<ul><li>Nested</li></ul></li></ol><table><tr><th colspan="2">Header</th></tr><tr><td>A</td><td>B</td></tr></table>' +
    '<pre>\n  &lt;img src=x&gt;</pre>';
  await pasteSimulated(page, 'a\u00a0b', supported);
  await decision(page, /^HTML admitted/);
  const positive = await page.evaluate(`(() => {
    const preview=document.getElementById('safe-preview'), link=preview.querySelector('a');
    return [getComputedStyle(preview.querySelector('h2')).fontSize,
      getComputedStyle(preview.querySelector('h2')).fontFamily, getComputedStyle(preview.querySelector('p')).backgroundColor,
      preview.querySelector('p').dataset.disclosure, link.dataset.citation, link.getAttribute('href'),
      preview.querySelector('ol').start, preview.querySelector('th').colSpan, preview.querySelector('pre').textContent];
  })()`);
  assert.deepEqual(positive, ['22px', 'Georgia', 'rgb(255, 255, 0)', 'present', 'known', null, 2, 2, '  <img src=x>']);
  assert.match(await text(page, 'export-diagnostic'), /href="https:\/\/fixture\.invalid\/cite"/);
  assert.equal(await page.evaluate("document.querySelector('#safe-preview a').click(); location.href"), artifact.href);
  record('supported formatting, citations, inert href and typed style');

  await click(page, 'copy-rich');
  await until(async () => (await text(page, 'copy-status')) === 'Synthetic rich specimen copied.', 'fixed rich write');
  const nativeRich = await pasteNative(page);
  assert.deepEqual(nativeRich.types, ['text/plain', 'text/html']);
  assert(nativeRich.fixedOnly);
  await decision(page, /^HTML admitted/);
  await pasteSimulated(page, 'a\u00a0b', supported);
  await click(page, 'copy-plain');
  await until(async () => (await text(page, 'copy-status')) === 'Captured plain text copied.', 'plain write');
  const nativePlain = await pasteNative(page);
  assert.deepEqual(nativePlain.types, ['text/plain']);
  assert(nativePlain.plainMarker);
  assert.equal(await text(page, 'admission-state'), 'HTML flavor absent.');
  record('actual clipboard accepts only fixed rich output or exact captured plain', { trusted: true });

  const hostile = '<p id="safe-preview" class="f" onclick="window.inertProbe=1" style="color:red; background:url(file:///synthetic)">' +
    'Safe &lt;img src=x&gt;</p><img src="file:///synthetic"><iframe src="https://fixture.invalid/frame"></iframe>' +
    '<object data="https://fixture.invalid/object"></object><script>window.inertProbe=1</script>' +
    '<link rel="stylesheet" href="https://fixture.invalid/s"><style>@import "https://fixture.invalid/s"; @font-face{font-family:x;src:url(https://fixture.invalid/f)}</style>' +
    '<base href="https://fixture.invalid/"><meta http-equiv="refresh" content="0;url=https://fixture.invalid">' +
    '<form action="https://fixture.invalid"><button formaction="file:///synthetic">form text</button></form>' +
    '<svg><use href="https://fixture.invalid/svg"/></svg><math><mtext>x</mtext></math><template><img src="https://fixture.invalid/t"></template>' +
    '<a href="java&#x73;cript:marker()">destination text</a>';
  await pasteSimulated(page, 'mismatched plain synthetic', hostile);
  await decision(page, /^HTML admitted/);
  const inert = await page.evaluate(`(() => {
    const p=document.getElementById('safe-preview'); return [p.textContent,
      p.querySelectorAll('img,iframe,object,form,svg,math,template,script,[href],[src],[onclick],[id],[name]').length,
      typeof window.inertProbe, getComputedStyle(p.querySelector('p')).backgroundImage];
  })()`);
  assert.deepEqual(inert, ['Safe <img src=x>form textdestination text', 0, 'undefined', 'none']);
  assert.match(await text(page, 'admission-loss'), /discarded-subtree/);
  await pasteSimulated(page, null, '<a data-provenance="source" href="#f">Disclosure is visible</a>');
  await decision(page, /^HTML admitted/);
  assert.match(await text(page, 'admission-loss'), /Export withheld \(unpreserved-provenance\)/);
  assert.equal(await text(page, 'export-diagnostic'), '');
  record('hostile markup is inert and unsafe loss of provenance withholds export');

  for (const [plain, html, want] of [
    [null, '', /^HTML flavor present and empty/],
    [null, '<p>\ud800</p>', /malformed-utf16/],
    ['mismatch', '<p a=x A=y>Dup</p>', /ambiguous-duplicate-attribute/],
    [null, '<div>'.repeat(60) + 'x', /depth-limit/],
    [null, '<p title="' + 'x'.repeat(2049) + '">x</p>', /attribute-length-limit/],
    [null, 'é'.repeat(1_050_000), /html-byte-limit/],
  ]) {
    await pasteSimulated(page, plain, html);
    await decision(page, want);
    assert.equal(await text(page, 'safe-preview'), '');
    assert.equal(await text(page, 'export-diagnostic'), '');
  }
  const start = performance.now();
  await pasteSimulated(page, null, '<!--' + 'é'.repeat(1_048_572) + '-->x');
  await decision(page, /^HTML admitted/);
  assert.equal(await text(page, 'safe-preview'), 'x');
  record('empty, surrogate, ambiguity, limits and exact two-MiB HTML', { elapsedMs: Number((performance.now() - start).toFixed(2)) });

  await page.evaluate(`(() => {
    let resolveWrite, rejectWrite;
    window.gmWrites = [];
    window.gmSettle = reject => reject ? rejectWrite(new DOMException('Synthetic denial','NotAllowedError')) : resolveWrite();
    const wait = () => new Promise((yes, no) => { resolveWrite=yes; rejectWrite=no; });
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
      writeText(value){gmWrites.push(value); return wait();},
      write(){gmWrites.push('fixed'); return wait();}
    }});
  })()`);
  await pasteSimulated(page, 'old synthetic', '<p>Old</p>');
  await click(page, 'select-plain');
  assert.equal(await page.evaluate("document.querySelector('#manual-text').value"), 'old synthetic');
  await click(page, 'copy-plain');
  assert.equal(await text(page, 'write-pending'), 'Clipboard write pending…');
  await click(page, 'copy-rich', true);
  await click(page, 'select-specimen', true);
  await pasteSimulated(page, 'replacement synthetic', '<p>Replacement</p>');
  await decision(page, /^HTML admitted/);
  assert.equal(await text(page, 'safe-preview'), 'Replacement');
  assert.equal(await text(page, 'write-pending'), 'Clipboard write pending…');
  assert(await page.evaluate("[...document.querySelectorAll('#copy-plain,#copy-rich,#select-plain,#select-specimen')].every(x=>x.disabled) && document.querySelector('#manual').hidden && document.querySelector('#manual-text').value === ''"));
  assert.deepEqual(await page.evaluate('gmWrites'), ['old synthetic']);
  await page.evaluate('gmSettle(false)');
  await until(() => page.evaluate("document.querySelector('#write-pending').hidden"), 'old write settled');
  assert.equal(await text(page, 'copy-status'), 'No copy requested.');

  await click(page, 'copy-rich');
  await click(page, 'reset');
  assert.equal(await text(page, 'write-pending'), 'Clipboard write pending…');
  assert.equal(await text(page, 'safe-preview'), '');
  await page.evaluate('gmSettle(true)');
  await until(() => page.evaluate("document.querySelector('#write-pending').hidden"), 'reset rejection settled');
  assert.equal(await text(page, 'copy-status'), 'No copy requested.');
  assert.deepEqual(await page.evaluate('gmWrites'), ['old synthetic', 'fixed']);
  assert(await page.evaluate("document.querySelector('#copy-plain').disabled && !document.querySelector('#select-specimen').disabled"));
  await page.evaluate('delete navigator.clipboard; delete window.gmSettle; delete window.gmWrites;');
  record('GM-R2A-001 delayed success and rejection across replacement and reset', { simulatedTiming: true });

  await browser.send('Browser.setPermission', { permission: { name: 'clipboard-write' }, setting: 'denied' });
  try {
    await click(page, 'copy-rich');
    await until(async () => (await text(page, 'copy-status')).startsWith('Copy denied by the browser'), 'focused permission denial');
    record('actual focused denial with explicit selection fallback');
  } finally {
    await browser.send('Browser.resetPermissions');
  }

  await page.evaluate(`(() => {
    window.gmOriginalEquality = Node.prototype.isEqualNode;
    Node.prototype.isEqualNode = () => false;
  })()`);
  await pasteSimulated(page, 'synthetic', '<p>synthetic</p>');
  await decision(page, /secondary-check/);
  assert.equal(await text(page, 'safe-preview'), '');
  assert.equal(await text(page, 'export-diagnostic'), '');
  await page.evaluate('Node.prototype.isEqualNode=gmOriginalEquality; delete window.gmOriginalEquality;');
  record('unexpected secondary DOM changes refuse preview and export', { simulatedSecondaryDifference: true });

  await page.evaluate(`(() => {
    window.gmOriginalWorker = Worker;
    window.gmHeldWorkers = [];
    window.Worker = class {
      postMessage() { gmHeldWorkers.push({ deliver: this.onmessage, terminated: false }); }
      terminate() { gmHeldWorkers.at(-1).terminated = true; }
    };
  })()`);
  await pasteSimulated(page, null, '<p>older operation</p>');
  await pasteSimulated(page, null, '<p>newer operation</p>');
  assert(await page.evaluate('gmHeldWorkers[0].terminated && !gmHeldWorkers[1].terminated'));
  await page.evaluate(`gmHeldWorkers[0].deliver({data:{
    status:'admitted', nodes:[{text:'stale synthetic result'}], issues:{}, exportHtml:'stale', discardedTextUnits:0
  }});`);
  assert.equal(await text(page, 'admission-state'), 'Inspecting HTML locally…');
  assert.equal(await text(page, 'safe-preview'), '');
  await decision(page, /parser-deadline/);
  assert(await page.evaluate('gmHeldWorkers[1].terminated'));
  assert.equal(await text(page, 'safe-preview'), '');
  await page.evaluate('window.Worker=gmOriginalWorker; delete window.gmOriginalWorker; delete window.gmHeldWorkers;');
  record('replacement discards stale worker result and deadline terminates stalled worker', { simulatedWorkerTiming: true });

  const originalCsp = await page.evaluate('gmTest.csp');
  const onlineBlobs = await page.evaluate('gmTest.ownedBlobs');
  assert.deepEqual(originalCsp, []);
  assert(await page.evaluate("localStorage.length === 0 && sessionStorage.length === 0"));

  const offline = await browser.tab({ workers: true });
  await offline.call('Page.addScriptToEvaluateOnNewDocument', { source: instrument });
  await offline.call('Network.setCacheDisabled', { cacheDisabled: true });
  await offline.call('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await navigate(offline);
  assert.equal(await offline.evaluate('navigator.onLine'), false);
  await pasteSimulated(offline, null, supported);
  await decision(offline, /^HTML admitted/);
  assert.match(await text(offline, 'safe-preview'), /Disclosure visible/);
  await pasteSimulated(offline, null, hostile);
  await decision(offline, /^HTML admitted/);
  assert.match(await text(offline, 'safe-preview'), /Safe <img src=x>/);
  const offlineBlobs = await offline.evaluate('gmTest.ownedBlobs');
  assert.deepEqual(await offline.evaluate('gmTest.csp'), []);
  record('fresh offline launch, isolated workers, no input-induced resource or navigation attempts', {
    ordinary: assertRequests(page, new Set(onlineBlobs), 1),
    offline: assertRequests(offline, new Set(offlineBlobs), 1),
  });

  const negative = await browser.tab();
  await negative.call('Page.addScriptToEvaluateOnNewDocument', { source: instrument });
  await navigate(negative);
  const denied = await negative.evaluate(`(() => {
    const blocked = [];
    for (const operation of [
      () => { document.createElement('div').innerHTML = '<b>test</b>'; },
      () => window.trustedTypes.createPolicy('default', {createHTML: x => x}),
      () => window.trustedTypes.createPolicy('glyphmendry-parser-worker', {createScriptURL: x => x}),
      () => new Worker('blob:null/00000000-0000-0000-0000-000000000000'),
    ]) {
      try {operation();blocked.push(false);} catch (error) {blocked.push(error.name === 'TypeError');}
    }
    return [blocked, typeof window.admissionBridge];
  })()`);
  assert.deepEqual(denied, [[true, true, true, true], 'undefined']);
  const rejectedCsp = await until(() => negative.evaluate('gmTest.csp.length >= 4 && gmTest.csp'), 'expected Trusted Types violations');
  record('isolated Trusted Types negative controls', { expectedPolicyViolations: rejectedCsp });
  console.log(JSON.stringify({ channel, completedChecks: passed }));
} finally {
  await browser.close();
}
