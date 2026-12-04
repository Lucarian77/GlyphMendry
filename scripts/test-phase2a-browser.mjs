import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { specimens } from '../prototype/phase-2a/specimen.mjs';
import { startBrowser } from './phase2a-local-browser.mjs';

const prototype = new URL('../dist/phase-2a/index.html', import.meta.url);
const nativeFixture = new URL('native-fixture.html', prototype);
const binaries = {
  edge: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  chrome: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
};
const channel = process.argv[2];
assert(Object.hasOwn(binaries, channel), 'Specify edge or chrome');
const results = [];

function record(check, outcome) {
  results.push(check);
  console.log(JSON.stringify({ channel, check, ...outcome }));
}

function inspectPackage() {
  const html = readFileSync(prototype, 'utf8');
  for (const tag of ['style', 'script']) {
    const content = html.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))[1];
    const hash = createHash('sha256').update(content).digest('base64');
    assert(html.includes(`'sha256-${hash}'`));
  }
  assert(!html.includes("'unsafe-inline'") && !html.includes("'unsafe-eval'"));
}

async function until(query, label) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const result = await query();
    if (result) return result;
    await delay(50);
  }
  throw new Error(`Timed out observing ${label}`);
}

async function go(tab, url) {
  await tab.call('Page.navigate', { url: url.href });
  await until(() => tab.evaluate(`location.href === ${JSON.stringify(url.href)} && document.readyState === 'complete'`), 'direct load');
}

async function focus(tab) {
  await tab.call('Page.bringToFront');
  await until(() => tab.evaluate('document.hasFocus()'), 'foreground browser focus');
}

function text(tab, id) {
  return tab.evaluate(`document.getElementById(${JSON.stringify(id)}).textContent`);
}

async function click(tab, id) {
  const [x, y, disabled] = await tab.evaluate(`(() => {
    const element = document.getElementById(${JSON.stringify(id)});
    element.scrollIntoView({block:'nearest'});
    const r = element.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2, !!element.disabled];
  })()`);
  assert(!disabled, `${id} must be enabled`);
  for (const type of ['mousePressed', 'mouseReleased']) {
    await tab.call('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  }
}

async function controlKey(tab, letter) {
  const code = letter.charCodeAt(0);
  await tab.call('Input.dispatchKeyEvent', {
    type: 'rawKeyDown', key: 'Control', code: 'ControlLeft', windowsVirtualKeyCode: 17, modifiers: 2,
  });
  try {
    for (const type of ['rawKeyDown', 'keyUp']) {
      await tab.call('Input.dispatchKeyEvent', {
        type, key: letter.toLowerCase(), code: `Key${letter}`, windowsVirtualKeyCode: code, modifiers: 2,
      });
    }
  } finally {
    await tab.call('Input.dispatchKeyEvent', {
      type: 'keyUp', key: 'Control', code: 'ControlLeft', windowsVirtualKeyCode: 17,
    });
  }
}

async function paste(tab) {
  await focus(tab);
  const before = await tab.evaluate('window.testObservations.pastes.length');
  await click(tab, 'intake');
  await controlKey(tab, 'V');
  const incoming = await until(() => tab.evaluate(
    `window.testObservations.pastes.length > ${before} && window.testObservations.pastes.at(-1)`,
  ), 'trusted paste event');
  assert(incoming.trusted, 'Expected native clipboard pipeline');
  return incoming;
}

async function fixturePaste(tab, entries) {
  await tab.evaluate(`(() => {
    const data = new DataTransfer();
    for (const [type, value] of ${JSON.stringify(entries)}) data.setData(type, value);
    document.querySelector('#intake').dispatchEvent(new ClipboardEvent('paste',
      {clipboardData: data, bubbles: true, cancelable: true}));
  })()`);
}

function confirmRich(incoming) {
  assert(incoming.types.includes('text/plain') && incoming.types.includes('text/html'));
  assert(incoming.textHasFixture && incoming.richHasFixture);
  assert(incoming.heading && incoming.list && incoming.table && incoming.strong);
  assert(incoming.fontFamily && incoming.largeFont && incoming.smallFont);
  assert(!incoming.hostileMarker);
}

const instrument = `(() => {
  const observations = { pastes: [], violations: [] };
  Object.defineProperty(window, 'testObservations', {value: observations});
  window.addEventListener('securitypolicyviolation', e => observations.violations.push(e.effectiveDirective));
  document.addEventListener('paste', e => {
    const plain = e.clipboardData?.getData('text/plain') ?? '';
    const html = e.clipboardData?.getData('text/html') ?? '';
    observations.pastes.push({
      trusted: e.isTrusted, types: [...(e.clipboardData?.types ?? [])],
      plainUnits: plain.length, htmlUnits: html.length,
      exactSyntheticPlain: plain.replace(/\\r\\n/g, '\\n') === ${JSON.stringify(specimens.plain)},
      exactPlainMarker: plain === 'a\\u00a0b',
      textHasFixture: plain.includes('GlyphMendry sample') && plain.includes('Alpha'),
      richHasFixture: html.includes('GlyphMendry sample') && html.includes('Alpha'),
      heading: /<h2\\b/i.test(html), list: /<ul\\b/i.test(html), table: /<table\\b/i.test(html),
      strong: /<strong\\b/i.test(html) || /font-weight:\\s*(bold|700)/i.test(html),
      fontFamily: /Georgia/i.test(html),
      largeFont: /22px|16\\.5pt/i.test(html), smallFont: /15px|11\\.25pt/i.test(html),
      hostileMarker: html.includes('fixture.invalid'), serializedDocumentWrapper: /<html[ >]/i.test(html),
      carriageReturns: plain.includes('\\r'),
    });
  }, {capture: true});
})()`;

inspectPackage();
const browser = await startBrowser(binaries[channel]);
try {
  const app = await browser.tab();
  const fixture = await browser.tab();
  for (const tab of [app, fixture]) {
    await tab.call('Page.addScriptToEvaluateOnNewDocument', { source: instrument });
  }
  await go(app, prototype);
  await go(fixture, nativeFixture);
  await focus(app);
  const launch = await app.evaluate(`(async () => ({
    scheme: location.protocol, secure: isSecureContext, focused: document.hasFocus(),
    online: navigator.onLine, hasClipboard: Boolean(navigator.clipboard),
    htmlWriteSupported: ClipboardItem.supports('text/html'),
    permission: (await navigator.permissions.query({name:'clipboard-write'})).state,
    activeBeforeClick: navigator.userActivation.isActive,
  }))()`);
  assert(launch.scheme === 'file:' && launch.secure && launch.focused && launch.hasClipboard);
  assert((await text(app, 'environment')).includes('file:'));
  record('normal direct-file launch', { result: 'pass', browser: browser.version.product, ...launch });

  const hostile = '<script>window.inertProbe = 1</script><img src="https://fixture.invalid/pixel" onerror="window.inertProbe=2">' +
    '<iframe src="https://fixture.invalid/frame"></iframe><style>p{background:url(https://fixture.invalid/css)}</style>';
  await fixturePaste(app, [['text/plain', 'a\u00a0b'], ['text/html', hostile]]);
  assert.equal(await app.evaluate("document.querySelector('#html-diagnostic').textContent"), JSON.stringify(hostile));
  assert.equal(await app.evaluate("document.querySelectorAll('img,iframe,[onerror]').length"), 0);
  assert.equal(await app.evaluate('typeof window.inertProbe'), 'undefined');
  assert.match(await text(app, 'capture'), /text\/plain: Present .*text\/html: Present/);
  record('scripted hostile and mismatched flavors', { result: 'pass', rendering: 'text only' });

  // The first OS clipboard write is an explicit copy of the fixed synthetic specimen.
  await click(app, 'copy-rich');
  await until(async () => (await text(app, 'copy-status')) === 'Synthetic rich specimen copied.', 'rich clipboard write');
  const apiCopy = await paste(app);
  confirmRich(apiCopy);
  assert(apiCopy.exactSyntheticPlain);
  record('synthetic ClipboardItem copy and destination paste', { result: 'pass', ...apiCopy });

  await focus(fixture);
  assert.deepEqual(await fixture.evaluate(`[
    getComputedStyle(document.querySelector('h2')).fontSize,
    getComputedStyle(document.querySelector('p')).fontSize,
  ]`), ['22px', '15px']);
  await controlKey(fixture, 'A');
  assert.match(await fixture.evaluate('getSelection().toString()'), /GlyphMendry sample[\s\S]*Alpha/);
  await controlKey(fixture, 'C');
  const baselineCopy = await paste(app);
  confirmRich(baselineCopy);
  record('native fixture selection copy and destination paste', {
    result: 'pass', ...baselineCopy,
    sameFlavorLengthsAsApiCopy: baselineCopy.plainUnits === apiCopy.plainUnits && baselineCopy.htmlUnits === apiCopy.htmlUnits,
  });

  await fixturePaste(app, [['text/plain', 'a\u00a0b'], ['text/html', hostile]]);
  await click(app, 'copy-plain');
  await until(async () => (await text(app, 'copy-status')) === 'Captured plain text copied.', 'plain clipboard write');
  const plainCopy = await paste(app);
  assert.deepEqual(plainCopy.types, ['text/plain']);
  assert(plainCopy.exactPlainMarker);
  await click(app, 'select-plain');
  assert(await app.evaluate("document.querySelector('#manual-text').value === 'a\\u00a0b'"));
  await click(app, 'reset');
  assert.equal(await text(app, 'capture'), 'No paste captured.');
  assert.equal(await text(app, 'html-diagnostic'), '');
  assert(await app.evaluate("document.querySelector('#manual').hidden && document.querySelector('#manual-text').value === ''"));
  const afterReset = await paste(app);
  assert(afterReset.exactPlainMarker, 'Reset must leave OS clipboard unchanged');
  record('plain copy, manual selection, and reset', { result: 'pass', ...plainCopy, clipboardSurvivedReset: true });

  for (const [entries, expected] of [
    [[['text/html', '<p>synthetic</p>']], /text\/plain: Absent/],
    [[['text/plain', ''], ['text/html', '']], /text\/plain: Present, empty .*text\/html: Present, empty/],
    [[['text/plain', '\ud800']], /isolated UTF-16 surrogates/],
    [[['text/plain', 'x'.repeat(2 * 1024 * 1024 + 1)]], /capture limit/],
  ]) {
    await fixturePaste(app, entries);
    assert.match(await text(app, 'capture'), expected);
    assert(await app.evaluate("document.querySelector('#copy-plain').disabled"));
  }
  record('scripted absent, empty, malformed, and oversized flavors', { result: 'pass', noClipboardWrites: true });

  await focus(fixture);
  const background = await app.evaluate(`(async () => {
    try { await navigator.clipboard.writeText('synthetic denied write'); return 'unexpected-success'; }
    catch (error) { return [document.hasFocus(), error.name]; }
  })()`);
  assert.deepEqual(background, [false, 'NotAllowedError']);
  await focus(app);
  record('real background clipboard denial', { result: 'pass', focused: background[0], error: background[1] });

  await browser.send('Browser.setPermission', { permission: { name: 'clipboard-write' }, setting: 'denied' });
  try {
    const policy = await app.evaluate("navigator.permissions.query({name:'clipboard-write'}).then(p => p.state)");
    assert.equal(policy, 'denied');
    await click(app, 'copy-rich');
    await until(async () => (await text(app, 'copy-status')).startsWith('Copy denied by the browser'), 'focused permission denial');
    record('real focused permission denial', { result: 'pass', permission: policy, fallback: 'Select synthetic plain text' });
  } finally {
    await browser.send('Browser.resetPermissions');
  }

  await app.evaluate("Object.defineProperty(navigator, 'clipboard', {value: undefined, configurable: true})");
  await click(app, 'copy-rich');
  assert.match(await text(app, 'copy-status'), /API unavailable.*Select synthetic plain text/);
  await app.evaluate("delete navigator.clipboard");
  await app.evaluate("window.originalSupports = ClipboardItem.supports; ClipboardItem.supports = () => false;");
  await click(app, 'copy-rich');
  assert.match(await text(app, 'copy-status'), /HTML clipboard MIME type unavailable.*Select synthetic plain text/);
  await app.evaluate("ClipboardItem.supports = window.originalSupports; delete window.originalSupports;");
  await app.evaluate(`Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {
    write() { return Promise.reject(new DOMException('Synthetic denial','NotAllowedError')); }
  }})`);
  await click(app, 'copy-rich');
  assert.match(await text(app, 'copy-status'), /Copy denied.*Select synthetic plain text/);
  await app.evaluate("delete navigator.clipboard");
  record('scripted missing API, unavailable MIME, and rejection fallbacks', { result: 'pass', simulated: true });

  await app.evaluate(`Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {
    write() { return new Promise(resolve => { window.finishTestWrite = resolve; }); }
  }})`);
  await click(app, 'copy-rich');
  assert.equal(await text(app, 'write-pending'), 'Clipboard write pending…');
  await click(app, 'reset');
  assert.equal(await text(app, 'write-pending'), 'Clipboard write pending…');
  await app.evaluate('window.finishTestWrite()');
  await until(() => app.evaluate("!document.querySelector('#copy-rich').disabled"), 'pending write completion');
  assert.equal(await text(app, 'copy-status'), 'No copy requested.');
  await app.evaluate("delete navigator.clipboard; delete window.finishTestWrite;");
  record('scripted pending write invalidated by reset', { result: 'pass', simulated: true });

  const onlineViolations = (await app.evaluate('window.testObservations.violations')).length;
  await app.call('Network.emulateNetworkConditions', {
    offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0,
  });
  await go(app, prototype);
  await focus(app);
  assert.equal(await app.evaluate('navigator.onLine'), false);
  await fixturePaste(app, [['text/plain', 'a\u00a0b'], ['text/html', hostile]]);
  await click(app, 'copy-rich');
  await until(async () => (await text(app, 'copy-status')) === 'Synthetic rich specimen copied.', 'offline clipboard write');
  const offline = await paste(app);
  confirmRich(offline);
  assert(offline.exactSyntheticPlain);
  const violations = onlineViolations + (await app.evaluate('window.testObservations.violations')).length +
    (await fixture.evaluate('window.testObservations.violations')).length;
  const pageEvents = [...app.events(), ...fixture.events()];
  const externalAttempts = pageEvents.filter(({ method, params }) =>
    method === 'Network.requestWillBeSent' && /^(https?|wss?):/i.test(params.request.url));
  const otherResources = pageEvents.filter(({ method, params }) =>
    method === 'Network.requestWillBeSent' && (params.type !== 'Document' || !params.request.url.startsWith('file:')));
  const blocked = pageEvents.filter(({ method, params }) => method === 'Network.loadingFailed' && params.blockedReason);
  const navigations = pageEvents.filter(({ method }) => method === 'Page.frameNavigated');
  assert.equal(navigations.length, 3);
  assert.deepEqual(navigations.map(({ params }) => params.frame.url).sort(), [prototype.href, prototype.href, nativeFixture.href].sort());
  assert.equal(violations, 0);
  assert.equal(externalAttempts.length, 0);
  assert.equal(otherResources.length, 0);
  assert.equal(blocked.length, 0);
  record('isolated offline direct launch and request observation', {
    result: 'pass', browserOffline: true, secure: true, ...offline,
    fileNavigations: navigations.length, externalAttempts: externalAttempts.length,
    otherResources: otherResources.length, blockedAttempts: blocked.length, cspViolations: violations,
  });
  console.log(JSON.stringify({ channel, completedChecks: results.length }));
} finally {
  await browser.close();
}
