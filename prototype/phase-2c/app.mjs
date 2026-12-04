import { htmlInputRefusal } from '../phase-2b/policy.mjs';
import { verifiedPreview } from '../phase-2b/detached.mjs';
import { clipboardFragment } from './alignment.mjs';
import { createSession, flavorState, makeCapture } from './session.mjs';
import { createReview } from './review.mjs';
import { transform, verifyReparse } from './transform.mjs';
import { createWorkerClient } from './worker-client.mjs';

export function setup(workerBytes) {
  const $ = id => document.getElementById(id);
  const session = createSession();
  const review = createReview(session);
  const worker = createWorkerClient(workerBytes);
  const selected = new Set();
  const excerptLimit = 4096;
  let pendingWrite = false;
  let importing = false;
  let applying = false;
  let epoch = 0;
  let view = null;
  let result = null;

  $('environment').textContent = `Scheme: ${location.protocol} | Secure context: ${isSecureContext ? 'yes' : 'no'}`;

  function originalPlain() {
    const plain = session.current()?.capture.plain;
    return plain?.length && plain.isWellFormed() ? plain : null;
  }

  function actions() {
    const hasPlain = originalPlain() !== null;
    $('scan').disabled = importing || session.current()?.capture.plain == null;
    $('attest').disabled = importing || $('profile').value !== 'prose' || !hasPlain;
    $('profile').disabled = importing;
    $('start').disabled = $('end').disabled = importing;
    $('apply').disabled = importing || applying || !view || !selected.size;
    $('restore').disabled = importing || !session.current();
    $('copy-original').disabled = $('select-original').disabled = pendingWrite || !hasPlain;
    $('copy-plain').disabled = $('select-plain').disabled = pendingWrite || !result;
    $('copy-rich').disabled = pendingWrite || result?.html == null;
    $('write-pending').hidden = !pendingWrite;
  }

  function clearManual() {
    $('manual-text').value = '';
    $('manual').hidden = true;
  }

  function clearResult() {
    if (applying) worker.cancel();
    applying = false;
    review.cancelPlan();
    epoch++;
    result = null;
    clearManual();
    clearManual();
    $('result-preview').replaceChildren();
    $('result-text').textContent = '';
    $('copy-status').textContent = '';
  }

  function clearScan() {
    clearResult();
    view = null;
    selected.clear();
    $('findings').replaceChildren();
    $('scan-status').textContent = '';
  }

  function discardReview() {
    clearScan();
    review.discard();
    $('attestation').textContent = 'No prose range attested.';
  }

  function excerpt(text) {
    if (text === null) return '';
    const quoted = JSON.stringify(text.slice(0, excerptLimit)).replace(
      /[\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g,
      c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
    );
    return quoted + (text.length > excerptLimit ? '\n[First 4,096 UTF-16 units.]' : '');
  }

  function setCapture(revision) {
    $('original-preview').replaceChildren();
    $('profile').value = 'inspect-only';
    $('start').value = '0';
    $('end').value = '';
    const plain = revision?.capture.plain ?? null;
    const html = revision?.capture.html ?? null;
    const describe = value => `${flavorState(value)}${value === null ? '' : ` (${value.length} UTF-16 units)`}`;
    $('capture-status').textContent = revision ? `Plain ${describe(plain)}. HTML ${describe(html)}.` : 'No paste captured.';
    $('original-text').textContent = excerpt(plain);
    $('alignment').textContent = revision && html === null ? 'Plain-only review is available.' : '';
  }

  function importedPreview(revision, fragment) {
    const a = revision.admission;
    if (a.status === 'refused') {
      $('alignment').textContent = `HTML refused (${a.reason}). Rich editing unavailable.`;
      return;
    }
    const issues = Object.entries(a.issues).map(([kind, count]) => `${kind} (${count})`);
    if (a.exportWithheld) issues.push(a.exportWithheld);
    const alignment = revision.alignment;
    const decision = alignment.status === 'aligned' ? 'Exact alignment available.' : `Rich inspection only (${alignment.reason}).`;
    const wrapper = alignment.clipboardWrapperRemoved ? ' Recognized clipboard framing excluded from inspection.' : '';
    $('alignment').textContent = decision + wrapper + (issues.length ? ` Admission loss: ${issues.join(', ')}.` : '');
    $('original-preview').replaceChildren(fragment);
  }

  async function inspect(revision) {
    const { html } = revision.capture;
    if (html === null) return;
    const refused = htmlInputRefusal(html);
    if (html === '' || refused) {
      $('alignment').textContent = `Rich inspection only (${refused ?? 'empty-html'}).`;
      return;
    }
    importing = true;
    $('alignment').textContent = 'Inspecting HTML locally…';
    actions();
    const reply = await worker.request(clipboardFragment(html));
    if (session.current() !== revision) return;
    importing = false;
    try {
      if (reply.error) {
        $('alignment').textContent = `HTML refused (${reply.error}). Rich editing unavailable.`;
        return;
      }
      const fragment = reply.response.status === 'admitted' ? verifiedPreview(window, reply.response.nodes) : null;
      if (reply.response.status === 'admitted' && !fragment) throw new Error('Secondary check failed');
      importedPreview(session.accept(revision, reply.response), fragment);
    } catch {
      session.replace(revision.capture);
      $('original-preview').replaceChildren();
      $('alignment').textContent = 'HTML refused (secondary-check). Rich editing unavailable.';
    } finally {
      actions();
    }
  }

  function reset() {
    worker.cancel();
    importing = false;
    discardReview();
    session.reset();
    $('intake').value = '';
    setCapture(null);
    actions();
  }

  $('intake').addEventListener('paste', event => {
    event.preventDefault();
    if (!event.isTrusted) return;
    reset();
    const data = event.clipboardData;
    if (!data) return;
    const types = new Set(data.types);
    const capture = makeCapture(types.has('text/plain') ? data.getData('text/plain') : null,
      types.has('text/html') ? data.getData('text/html') : null);
    if (!capture) {
      $('capture-status').textContent = 'Paste refused (capture-limit).';
      return;
    }
    const revision = session.replace(capture);
    setCapture(revision);
    actions();
    void inspect(revision);
  });
  $('intake').addEventListener('input', () => { $('intake').value = ''; });
  document.addEventListener('dragover', event => event.preventDefault());
  document.addEventListener('drop', event => event.preventDefault());
  window.addEventListener('pagehide', reset);
  $('reset').addEventListener('click', reset);

  for (const [id, event] of [['profile', 'change'], ['start', 'input'], ['end', 'input']]) {
    $(id).addEventListener(event, () => { discardReview(); actions(); });
  }
  $('attest').addEventListener('click', event => {
    if (!event.isTrusted || $('attest').disabled) return;
    clearScan();
    const start = $('start').valueAsNumber;
    const end = $('end').valueAsNumber;
    const accepted = review.attest(session.current(), start, end);
    const visible = accepted && end <= excerptLimit;
    if (!visible) review.discard();
    $('attestation').textContent = visible ? `Attested plain UTF-16 [${start}, ${end}).` : 'Attestation refused. Use a valid range in the displayed original.';
    actions();
  });

  $('scan').addEventListener('click', event => {
    if (!event.isTrusted || $('scan').disabled) return;
    clearScan();
    const scanned = review.scan(session.current(), $('profile').value);
    if (!scanned) return;
    view = scanned;
    $('scan-status').textContent = `${scanned.result.findings.length} findings (${scanned.result.status}).`;
    const fragment = document.createDocumentFragment();
    for (const { finding, selectable } of scanned.findings) {
      const row = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.disabled = !selectable;
      input.addEventListener('change', event => {
        if (!event.isTrusted || view !== scanned || input.disabled) return;
        clearResult();
        if (input.checked) selected.add(finding.id);
        else selected.delete(finding.id);
        actions();
      });
      const point = finding.value.toString(16).toUpperCase().padStart(4, '0');
      const decision = selectable ? 'Replace with U+0020 SPACE' : `Inspection (${finding.review === 'eligible' ? 'alignment or scan limit' : finding.review})`;
      row.append(input, `U+${point} ${finding.officialName ?? finding.ruleId} [${finding.start}, ${finding.end}) · ${decision}`);
      fragment.append(row);
    }
    $('findings').replaceChildren(fragment);
    actions();
  });

  function applyRefusal(reason) {
    clearResult();
    $('result-text').textContent = `Result refused (${reason}).`;
    actions();
  }

  async function applySelected() {
    clearResult();
    const prepared = review.prepare(view, [...selected]);
    if (!prepared.ok) return applyRefusal(prepared.reason);
    const token = epoch;
    const transaction = prepared.value;
    applying = true;
    actions();
    try {
      const proposed = transform(review, transaction);
      if (!proposed.ok) return applyRefusal(proposed.reason);
      const draft = proposed.draft;
      let fragment = null;
      if (draft.html !== null) {
        $('result-text').textContent = 'Validating reviewed result…';
        const reply = await worker.request(draft.html);
        if (token !== epoch || !review.current(transaction)) return;
        if (reply.error || !verifyReparse(draft, reply.response)) return applyRefusal(reply.error ?? 'export-reparse');
        fragment = verifiedPreview(window, reply.response.nodes);
        if (!fragment) return applyRefusal('secondary-check');
      }
      if (token !== epoch || !review.current(transaction)) return;
      $('result-text').textContent = excerpt(draft.plain);
      if (fragment) $('result-preview').replaceChildren(fragment);
      result = Object.freeze({ plain: draft.plain, html: draft.html, transaction });
    } catch {
      if (token === epoch) applyRefusal('result-validation');
    } finally {
      if (token === epoch) { applying = false; actions(); }
    }
  }

  $('apply').addEventListener('click', event => {
    if (event.isTrusted && !$('apply').disabled) void applySelected();
  });

  $('restore').addEventListener('click', event => {
    if (!event.isTrusted || $('restore').disabled) return;
    worker.cancel();
    discardReview();
    const restored = session.restore();
    setCapture(restored);
    if (restored.admission) {
      try {
        const fragment = restored.admission.status === 'admitted' ? verifiedPreview(window, restored.admission.nodes) : null;
        if (restored.admission.status === 'admitted' && !fragment) throw new Error('Secondary check failed');
        importedPreview(restored, fragment);
      } catch {
        // A failed secondary comparison also revokes the restored admission.
        session.replace(restored.capture);
        $('original-preview').replaceChildren();
        $('alignment').textContent = 'HTML refused (secondary-check). Rich editing unavailable.';
      }
    } else if (restored.capture.html !== null) void inspect(restored);
    actions();
  });

  function currentResult() {
    return result && review.current(result.transaction) ? result : null;
  }

  function clearManual() {
    $('manual-text').value = '';
    $('manual').hidden = true;
  }

  async function write(event, format) {
    if (!event.isTrusted || pendingWrite) return;
    const valid = currentResult();
    const plain = format === 'original' ? originalPlain() : valid?.plain;
    const html = format === 'rich' ? valid?.html : null;
    if (plain == null || (format === 'rich' && html == null)) return;
    clearManual();
    if (!document.hasFocus() || navigator.userActivation?.isActive === false) {
      $('copy-status').textContent = 'Copy requires a focused window and an active gesture.';
      return;
    }
    const clipboard = navigator.clipboard;
    const rich = format === 'rich';
    if (rich ? !clipboard?.write || typeof ClipboardItem !== 'function' : !clipboard?.writeText) {
      $('copy-status').textContent = 'Clipboard API unavailable for this format.';
      return;
    }
    if (rich && typeof ClipboardItem.supports === 'function' &&
        (!ClipboardItem.supports('text/html') || !ClipboardItem.supports('text/plain'))) {
      $('copy-status').textContent = 'Native clipboard MIME support unavailable for rich results.';
      return;
    }
    const token = epoch;
    pendingWrite = true;
    actions();
    try {
      if (rich) await clipboard.write([new ClipboardItem({
        'text/plain': new Blob([plain], { type: 'text/plain' }),
        'text/html': new Blob([html], { type: 'text/html' }),
      })]);
      else await clipboard.writeText(plain);
      if (token === epoch) $('copy-status').textContent = rich ? 'Reviewed rich result copied.' : 'Plain text copied.';
    } catch (error) {
      if (token === epoch) $('copy-status').textContent = error?.name === 'NotAllowedError' ? 'Copy denied by the browser.' : 'Clipboard write failed.';
    } finally {
      pendingWrite = false;
      actions();
    }
  }

  for (const kind of ['original', 'plain', 'rich']) {
    $('copy-' + kind).addEventListener('click', event => { void write(event, kind); });
  }
  for (const kind of ['original', 'plain']) {
    $('select-' + kind).addEventListener('click', event => {
      if (!event.isTrusted || pendingWrite) return;
      const plain = kind === 'original' ? originalPlain() : currentResult()?.plain;
      if (plain == null) return;
      $('manual-text').value = plain;
      $('manual').hidden = false;
      $('manual-text').focus();
      $('manual-text').select();
      $('copy-status').textContent = 'Plain text selected. Manual copying can normalize line endings.';
    });
  }
  actions();
}
