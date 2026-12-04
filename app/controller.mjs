import { htmlInputRefusal } from '../prototype/phase-2b/policy.mjs';
import { verifiedPreview } from '../prototype/phase-2b/detached.mjs';
import { clipboardFragment } from '../prototype/phase-2c/alignment.mjs';
import { createSession, flavorState, makeCapture } from '../prototype/phase-2c/session.mjs';
import { createReview } from '../prototype/phase-2c/review.mjs';
import { transform, verifyReparse } from '../prototype/phase-2c/transform.mjs';
import { createWorkerClient } from '../prototype/phase-2c/worker-client.mjs';
import { mountFindings } from './findings.mjs';
import { codePoint, excerpt, pageRange } from './presentation.mjs';
import { mountTheme } from './theme.mjs';

export function setup(workerBytes) {
  const $ = id => document.getElementById(id);
  const session = createSession();
  const review = createReview(session);
  const worker = createWorkerClient(workerBytes);
  const selected = new Set();
  const displayFindings = mountFindings($, selected,
    candidate => candidate === view && session.current() === view.revision,
    () => { clearResult(); actions(); });
  let pendingWrite = false;
  let importing = false;
  let applying = false;
  let epoch = 0;
  let view = null;
  let result = null;
  let eligibleCount = 0;
  let displayedOriginalEnd = 0;
  let changePage = 1;

  mountTheme($('theme'), document.documentElement);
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
    $('apply').disabled = importing || applying || view?.result.status !== 'complete' || !selected.size;
    $('restore').disabled = importing || !session.current();
    $('copy-original').disabled = $('select-original').disabled = pendingWrite || !hasPlain;
    $('copy-plain').disabled = $('select-plain').disabled = pendingWrite || !result;
    $('copy-rich').disabled = pendingWrite || result?.html == null;
    $('write-pending').hidden = !pendingWrite;
    $('metric-findings').textContent = view?.findings.length ?? '—';
    $('metric-eligible').textContent = view ? eligibleCount : '—';
    $('metric-selected').textContent = view ? selected.size : '—';
    $('view-result').hidden = result === null;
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
    renderChanges(null);
    $('result-preview').replaceChildren();
    $('result-format').hidden = true;
    showExcerpt('result', null);
    resultMessage('Apply selected corrections to create a reviewed result.');
    $('copy-status').textContent = '';
    $('review-feedback').textContent = '';
  }

  function clearScan() {
    clearResult();
    view = null;
    eligibleCount = 0;
    selected.clear();
    displayFindings(null);
    $('scan-status').textContent = 'Scan the original to inspect its Unicode characters.';
  }

  function discardReview() {
    clearScan();
    review.discard();
    $('attestation').textContent = 'No prose range attested.';
  }

  function showExcerpt(kind, text) {
    const display = excerpt(text ?? '');
    const { end } = display;
    const readable = $(kind + '-readable');
    const note = $(kind + '-note');
    const visible = text !== null;
    readable.hidden = note.hidden = $(kind + '-diagnostics').hidden = !visible;
    $(kind + '-diagnostics').open = false;
    readable.textContent = display.readable;
    $(kind + '-text').textContent = visible ? display.diagnostic : '';
    note.textContent = visible ? 'Plain text · ' + (end < text.length ? 'excerpt ' : '') +
      'UTF-16 [0, ' + end.toLocaleString('en-US') + ')' + (end < text.length ? ' of ' + text.length.toLocaleString('en-US') : '') : '';
    return end;
  }

  function renderChanges(edits) {
    const changes = $('changes');
    $('change-list').replaceChildren();
    changes.hidden = !edits?.length;
    if (changes.hidden) {
      changePage = 1;
      changes.open = false;
      $('change-summary').textContent = 'Applied corrections';
      $('change-page-status').textContent = '';
      return;
    }
    const range = pageRange(edits.length, changePage);
    $('change-summary').textContent = edits.length + (edits.length === 1 ? ' applied correction' : ' applied corrections');
    $('change-pages').hidden = range.pages === 1;
    $('change-prev').setAttribute('aria-disabled', String(range.page === 1));
    $('change-next').setAttribute('aria-disabled', String(range.page === range.pages));
    $('change-page-status').textContent = 'Page ' + range.page + ' of ' + range.pages;
    const fragment = document.createDocumentFragment();
    for (const edit of edits.slice(range.start, range.end)) {
      const row = document.createElement('li');
      row.textContent = 'UTF-16 [' + edit.start + ', ' + edit.end + ') · ' + codePoint(edit.expectedCodeUnit) +
        ' NO-BREAK SPACE → ' + codePoint(edit.replacementCodeUnit) + ' SPACE';
      fragment.append(row);
    }
    $('change-list').append(fragment);
  }
  for (const [id, step] of [['change-prev', -1], ['change-next', 1]]) {
    $(id).addEventListener('click', event => {
      if (!event.isTrusted || $(id).getAttribute('aria-disabled') === 'true') return;
      const active = currentResult();
      if (!active) return;
      changePage += step;
      renderChanges(active.transaction.plan.edits);
    });
  }

  function resultMessage(message, refusal = false) {
    $('result-empty').hidden = !message;
    $('result-empty').classList.toggle('refusal', refusal);
    $('result-empty').textContent = message;
  }

  function alignmentMessage(message, refusal = false) {
    $('alignment').classList.toggle('refusal', refusal);
    $('alignment').textContent = message;
  }

  function setCapture(revision) {
    $('original-preview').replaceChildren();
    $('original-format').hidden = true;
    $('profile').value = 'inspect-only';
    $('start').value = '0';
    $('end').value = '';
    const plain = revision?.capture.plain ?? null;
    const html = revision?.capture.html ?? null;
    const describe = value => `${flavorState(value)}${value === null ? '' : ` (${value.length} UTF-16 units)`}`;
    $('capture-status').textContent = revision ? `Plain ${describe(plain)}. HTML ${describe(html)}.` : 'No paste captured.';
    $('original-empty').hidden = plain !== null;
    $('original-empty').textContent = revision ? 'No plain-text flavor was supplied by the paste source.' : 'Pasted text will appear here.';
    displayedOriginalEnd = showExcerpt('original', plain);
    alignmentMessage(revision && html === null ? 'Plain-only review is available.' : '');
  }

  function importedPreview(revision, fragment) {
    const a = revision.admission;
    if (a.status === 'refused') {
      alignmentMessage(`HTML refused (${a.reason}). Rich editing unavailable.`, true);
      return;
    }
    const issues = Object.entries(a.issues).map(([kind, count]) => `${kind} (${count})`);
    if (a.exportWithheld) issues.push(a.exportWithheld);
    if (a.discardedTextUnits) issues.push(`${a.discardedTextUnits} discarded UTF-16 text units`);
    const alignment = revision.alignment;
    const decision = alignment.status === 'aligned' ? 'Exact alignment available.' : `Rich inspection only (${alignment.reason}).`;
    const wrapper = alignment.clipboardWrapperRemoved ? ' Recognized clipboard framing excluded from inspection.' : '';
    alignmentMessage(decision + wrapper + (issues.length ? ` Admission loss: ${issues.join(', ')}.` : ''), alignment.status !== 'aligned');
    $('original-preview').replaceChildren(fragment);
    $('original-format').hidden = false;
  }

  async function inspect(revision) {
    const { html } = revision.capture;
    if (html === null) return;
    const refused = htmlInputRefusal(html);
    if (html === '' || refused) {
      alignmentMessage(`Rich inspection only (${refused ?? 'empty-html'}).`, true);
      return;
    }
    importing = true;
    alignmentMessage('Inspecting HTML locally…');
    actions();
    const reply = await worker.request(clipboardFragment(html));
    if (session.current() !== revision) return;
    importing = false;
    try {
      if (reply.error) {
        alignmentMessage(`HTML refused (${reply.error}). Rich editing unavailable.`, true);
        return;
      }
      const fragment = reply.response.status === 'admitted' ? verifiedPreview(window, reply.response.nodes) : null;
      if (reply.response.status === 'admitted' && !fragment) throw new Error('Secondary check failed');
      importedPreview(session.accept(revision, reply.response), fragment);
    } catch {
      session.replace(revision.capture);
      $('original-preview').replaceChildren();
      alignmentMessage('HTML refused (secondary-check). Rich editing unavailable.', true);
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
    if (!types.has('text/plain') && !types.has('text/html')) {
      $('capture-status').textContent = 'Paste refused. Use plain or rich text from the clipboard.';
      return;
    }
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
  $('focus-intake').addEventListener('click', () => $('intake').focus());
  document.addEventListener('dragover', event => event.preventDefault());
  document.addEventListener('drop', event => event.preventDefault());
  window.addEventListener('pagehide', reset);
  $('reset').addEventListener('click', event => {
    if (!event.isTrusted) return;
    reset();
    $('intake').focus();
    $('review-feedback').textContent = 'Session cleared.';
  });

  for (const [id, event] of [['profile', 'change'], ['start', 'input'], ['end', 'input']]) {
    $(id).addEventListener(event, () => { discardReview(); actions(); });
  }
  $('attest').addEventListener('click', event => {
    if (!event.isTrusted || $('attest').disabled) return;
    clearScan();
    const start = $('start').valueAsNumber;
    const end = $('end').valueAsNumber;
    const visible = end <= displayedOriginalEnd && review.attest(session.current(), start, end);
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
    eligibleCount = scanned.findings.reduce((count, row) => count + Number(row.selectable), 0);
    $('scan-status').textContent = `${scanned.result.findings.length} findings (${scanned.result.status}).` +
      (scanned.result.status !== 'complete' ? ' Partial scan. Corrections are unavailable.' :
        eligibleCount ? ' Select individual corrections to review.' : ' No eligible corrections.');
    displayFindings(scanned);
    actions();
  });

  function applyRefusal(reason) {
    clearResult();
    resultMessage(`Result refused (${reason}).`, true);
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
        resultMessage('Validating reviewed result…');
        const reply = await worker.request(draft.html);
        if (token !== epoch || !review.current(transaction)) return;
        if (reply.error || !verifyReparse(draft, reply.response)) return applyRefusal(reply.error ?? 'export-reparse');
        fragment = verifiedPreview(window, reply.response.nodes);
        if (!fragment) return applyRefusal('secondary-check');
      }
      if (token !== epoch || !review.current(transaction)) return;
      showExcerpt('result', draft.plain);
      resultMessage('');
      if (fragment) $('result-preview').replaceChildren(fragment);
      $('result-format').hidden = !fragment;
      result = Object.freeze({ plain: draft.plain, html: draft.html, transaction });
      renderChanges(transaction.plan.edits);
      $('review-feedback').textContent = 'Reviewed result ready. ' + $('change-summary').textContent + '.';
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
        alignmentMessage('HTML refused (secondary-check). Rich editing unavailable.', true);
      }
    } else if (restored.capture.html !== null) void inspect(restored);
    $('original-title').focus({ preventScroll: true });
    $('review-feedback').textContent = 'Original restored. Review selections cleared.';
    actions();
  });

  function currentResult() {
    return result && review.current(result.transaction) ? result : null;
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
