import { htmlInputRefusal } from '../prototype/phase-2b/policy.mjs';
import { verifiedPreview } from './rich-policy/detached.mjs';
import { clipboardFragment } from '../prototype/phase-2c/alignment.mjs';
import { makeCapture } from '../prototype/phase-2c/session.mjs';
import { createSession } from './rich-policy/session.mjs';
import { transform } from './rich-policy/transform.mjs';
import { createWorkerClient } from './rich-policy/worker-client.mjs';
import { character, excerpt, pageRange, previewChanges, readableText, visualizeText } from './presentation.mjs';
import { mountTheme } from './theme.mjs';
import { createRichAlignment, unchangedRichDraft, verifyRichOutput } from './rich-output.mjs';
import { cleanupScope, createWholeCleanup, exactCleanedText } from './whole-cleanup.mjs';

const visible = element => !element.closest('[aria-hidden="true"],[inert]') &&
  element.checkVisibility({ visibilityProperty: true, opacityProperty: true });
function characterCount(text) {
  let count = text.length;
  for (const pair of text.matchAll(/[\ud800-\udbff][\udc00-\udfff]/g)) count--;
  return count.toLocaleString('en-US');
}

export function setup(workerBytes) {
  const $ = id => document.getElementById(id);
  const session = createSession();
  const alignmentFor = createRichAlignment();
  const review = createWholeCleanup(session, alignmentFor);
  const worker = createWorkerClient(workerBytes);
  const scope = $('cleanup-scope');
  const copy = $('copy-output');
  const copyPlain = $('copy-plain');
  const showInvisible = $('show-invisible');
  const showChanges = $('show-changes');
  let clean = $('clean');
  let view = null;
  let result = null;
  let unchanged = null;
  let checkingUnchanged = false;
  let unchangedFailed = false;
  let restored = false;
  let originalPlain = null;
  let originalFormatted = false;
  let comparison = 'plain';
  let comparisonChosen = false;
  let importing = false;
  let applying = false;
  let pendingWrite = false;
  let fallbackFor = null;
  let failed = false;
  let epoch = 0;
  let findingPage = 1;

  scope.textContent = cleanupScope;
  mountTheme($('theme'), document.documentElement);

  function renderComparison() {
    $('view-formatted').disabled = !originalFormatted;
    for (const choice of ['formatted', 'plain']) {
      const tab = $('view-' + choice);
      tab.setAttribute('aria-selected', String(comparison === choice));
      tab.tabIndex = comparison === choice ? 0 : -1;
    }
    $('comparison').setAttribute('aria-labelledby', 'view-' + comparison);
    $('visual-legend').hidden = comparison !== 'plain' || !showInvisible.checked;
    $('changes-legend').hidden = comparison !== 'plain' || !showChanges.checked || !result;
    $('original-plain').hidden = comparison !== 'plain' || session.current()?.capture.plain == null;
    $('original-format').hidden = comparison !== 'formatted' || !originalFormatted;
    const preview = previewOutput();
    $('result-plain').hidden = !preview || (comparison !== 'plain' && preview.html !== null);
    $('result-format').hidden = comparison !== 'formatted' || preview?.html == null;
    const count = result?.transaction.plan.edits.length;
    $('result-caption').textContent = result ? count + (count === 1 ? ' correction' : ' corrections') :
      preview ? comparison === 'formatted' && preview.html === null ? 'Unchanged text — Plain-text output only' : 'Unchanged' : '';
    const empty = $('original-empty');
    empty.hidden = !$('original-plain').hidden || !$('original-format').hidden;
    empty.textContent = session.current() ? 'This paste has no plain text preview.' : 'Pasted text will appear here.';
  }

  function setComparison(choice) {
    if (choice === 'formatted' && !originalFormatted) return;
    comparisonChosen = true;
    comparison = choice;
    if (choice === 'formatted' && (showInvisible.checked || showChanges.checked)) {
      showInvisible.checked = showChanges.checked = false;
      renderText();
    }
    renderComparison();
  }

  for (const choice of ['formatted', 'plain']) {
    const tab = $('view-' + choice);
    tab.addEventListener('click', () => setComparison(choice));
    tab.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const next = !originalFormatted || event.key === 'End' ? 'plain'
        : event.key === 'Home' || choice === 'plain' ? 'formatted' : 'plain';
      setComparison(next);
      $('view-' + next).focus();
    });
  }

  function renderExcerpt(kind, text) {
    const pane = $(kind + '-readable');
    const note = $(kind + '-note');
    if (text === null) {
      pane.replaceChildren();
      note.textContent = '';
      return;
    }
    const display = excerpt(text);
    const partial = display.end < text.length;
    const description = kind === 'result' ? 'Copy includes the full output text.' : 'Cleanup and copy use the full pasted text.';
    note.textContent = partial ? 'Preview excerpt. More text follows. ' + description : '';
    const currentResult = result?.transaction.view === view && view?.revision === session.current() ? result : null;
    const edits = showChanges.checked ? currentResult?.transaction.plan.edits ?? [] : [];
    const changes = previewChanges(edits, display.end);
    const render = showInvisible.checked ? visualizeText : readableText;
    if (!changes.visible.length) {
      pane.textContent = showInvisible.checked ? visualizeText(text.slice(0, display.end)) : display.readable;
      return;
    }
    const parts = document.createDocumentFragment();
    let cursor = 0;
    for (const edit of changes.visible) {
      const mark = document.createElement('mark');
      mark.dataset.start = String(edit.start);
      mark.dataset.end = String(edit.end);
      const original = kind === 'original';
      mark.textContent = original ? '[NBSP]' : '[SPACE]';
      mark.title = (original ? 'U+00A0 NO-BREAK SPACE' : 'U+0020 SPACE') +
        ` · UTF-16 offsets ${edit.start}–${edit.end}`;
      parts.append(render(text.slice(cursor, edit.start)), mark);
      cursor = edit.end;
    }
    parts.append(render(text.slice(cursor, display.end)));
    pane.replaceChildren(parts);
    if (changes.limited) note.textContent += ' Showing the first 128 applied changes in this preview.';
  }

  function renderText() {
    renderExcerpt('original', session.current()?.capture.plain ?? null);
    renderExcerpt('result', previewOutput()?.plain ?? null);
  }

  function renderFindings() {
    const findings = view?.result.findings ?? [];
    const disclosure = $('visualization');
    disclosure.hidden = !findings.length && !session.current()?.capture.plain;
    const list = $('findings');
    if (!disclosure.open) {
      list.replaceChildren();
      $('finding-pages').hidden = true;
      $('page-status').textContent = '';
      return;
    }
    const range = pageRange(findings.length, findingPage);
    findingPage = range.page;
    const applied = new Set(result?.transaction.plan.edits.map(edit => edit.start));
    const rows = document.createDocumentFragment();
    for (const finding of findings.slice(range.start, range.end)) {
      const row = document.createElement('li');
      const name = document.createElement('strong');
      const details = character(finding);
      name.textContent = details.name + ' (' + details.point + ')';
      const protectedFinding = finding.review === 'protected-rule' || finding.review === 'protected-context';
      row.append(name, ' · Line ' + finding.line + ', column ' + finding.columnUtf16 +
        ' · ' + (applied.has(finding.start) ? 'Corrected to a regular space' : protectedFinding ? 'Preserved · Protected' : 'Preserved'));
      rows.append(row);
    }
    list.replaceChildren(rows);
    $('page-status').textContent = findings.length
      ? `Page ${range.page} of ${range.pages} · Showing ${range.start + 1}–${range.end} of ${findings.length} reported findings`
      : 'No detected characters to list.';
    $('finding-pages').hidden = range.pages === 1;
    $('finding-prev').disabled = range.page === 1;
    $('finding-next').disabled = range.page === range.pages;
  }

  $('visualization').addEventListener('toggle', renderFindings);
  for (const control of [showInvisible, showChanges]) {
    control.addEventListener('change', () => {
      if (control.checked) setComparison('plain');
      renderText();
      renderComparison();
    });
  }
  for (const [id, step] of [['finding-prev', -1], ['finding-next', 1]]) {
    $(id).addEventListener('click', event => {
      if (!event.isTrusted || $(id).disabled || !$('visualization').open) return;
      findingPage += step;
      renderFindings();
      if ($(id).disabled) $(step > 0 ? 'finding-prev' : 'finding-next').focus();
    });
  }

  function output() {
    if (importing || applying || checkingUnchanged) return null;
    if (result) return { plain: result.plain, html: result.html, identity: result };
    if (unchanged) return { plain: unchanged.plain, html: unchanged.html, identity: unchanged };
    if (!originalPlain) return null;
    return { plain: originalPlain, html: null, identity: session.current() };
  }

  function previewOutput() {
    if (result || unchanged) return output();
    if (view?.result.status !== 'complete') return null;
    return (!view.eligibleCount || restored || failed || unchangedFailed) ? output() : null;
  }

  function outputState() {
    if (importing) return 'Checking pasted formatting…';
    if (applying) return 'Checking the cleaned text…';
    if (checkingUnchanged) return 'Verifying unchanged formatting…';
    if (result) return 'Cleanup complete. Copy includes the full result.';
    if (failed) return 'Cleanup could not be verified. The original text is unchanged.';
    if (!session.current()) return 'Paste text to begin.';
    if (!originalPlain) return 'This paste has no usable plain text.';
    if (view?.result.status !== 'complete') return 'Inspection reached its limit. All text was left unchanged.';
    if (unchangedFailed) return 'Formatting could not be verified. The original plain text is unchanged.';
    if (!view.result.findings.length) return 'No targeted Unicode characters detected. No changes required.';
    if (view.blocked) return 'Cleanup reached its context limit. All text was left unchanged.';
    if (!view.eligibleCount) return 'No supported changes are available. Detected characters were left unchanged.';
    return 'Supported spacing changes are available.';
  }

  function formattingBadge(revision, current) {
    if (!revision) return 'Awaiting paste';
    if (revision.capture.html === null) return originalPlain ? 'Plain text' : 'Unavailable';
    if (current && current.html !== null) return 'Validated formatted output';
    if (importing || applying || checkingUnchanged) return 'Checking formatting';
    if (view?.alignment && !view.blocked && view.result.status === 'complete' &&
        view.eligibleCount && !failed && !unchangedFailed && !result) return 'Formatting pending cleanup';
    return 'Formatting limited';
  }

  function processingBadge(revision) {
    if (importing || applying || checkingUnchanged) return 'Checking text';
    if (result) return 'Cleanup complete';
    if (failed) return 'Cleanup failed';
    if (!revision) return 'Ready to paste';
    if (!originalPlain) return 'Inspection unavailable';
    if (view?.result.status !== 'complete') return 'Inspection incomplete';
    if (view.blocked) return 'Cleanup unavailable';
    if (!view.result.findings.length) return 'No changes needed';
    return view.eligibleCount ? 'Ready to clean' : 'Findings preserved';
  }

  function update() {
    const revision = session.current();
    const canClean = !!view?.eligibleCount && !result && !importing && !applying && !checkingUnchanged && !failed;
    clean.disabled = !canClean || pendingWrite;
    clean.hidden = !!result || applying || (!!view && !view.eligibleCount);
    scope.hidden = !canClean;
    $('cancel-clean').hidden = !applying;
    $('reset').disabled = !revision && $('capture-status').textContent === 'Ready for clipboard text.';
    $('restore').disabled = !revision || importing;
    const current = output();
    const plainFallback = !!current && current.html === null && revision?.capture.html != null;
    const refusedRich = plainFallback && (unchangedFailed || failed || view?.alignment?.status !== 'aligned');
    copy.hidden = !current;
    copy.disabled = pendingWrite || !current;
    copy.classList.toggle('primary', !!result || !canClean);
    copyPlain.hidden = !current || current.html === null;
    copyPlain.disabled = pendingWrite || copyPlain.hidden;
    showInvisible.disabled = revision?.capture.plain == null;
    showChanges.disabled = !result;
    const copyLabel = result ? 'Copy cleaned text' : refusedRich ? 'Copy original as plain text' : 'Copy unchanged text';
    if (copy.textContent !== copyLabel) copy.textContent = copyLabel;
    $('copy-format').textContent = !current ? '' : current.html !== null ? 'Formatted text' :
      plainFallback ? 'Plain text only. Formatting will be omitted.' : 'Plain text';
    $('format-badge').textContent = formattingBadge(revision, current);
    $('processing-badge').textContent = processingBadge(revision);
    $('write-pending').hidden = !pendingWrite;
    $('fallback').hidden = !current || fallbackFor !== current.identity;
    $('select-manual').disabled = pendingWrite || $('fallback').hidden;
    const detected = view?.result.findings.length;
    const corrected = result?.transaction.plan.edits.length ?? 0;
    const lowerBound = view && view.result.status !== 'complete' ? '+' : '';
    $('metric-findings').textContent = detected === undefined ? '—' : detected + lowerBound;
    $('metric-corrected').textContent = detected === undefined ? '—' : corrected;
    $('metric-preserved').textContent = detected === undefined ? '—' : (detected - corrected) + lowerBound;
    const status = outputState() + (result && comparison === 'formatted' && result.html === null
      ? ' Choose Plain text to view the result.' : '');
    if ($('result-empty').textContent !== status) $('result-empty').textContent = status;
    $('result-empty').classList.toggle('refusal', failed || !!view?.blocked || !!lowerBound);
    renderComparison();
  }

  function clearFallback() {
    fallbackFor = null;
    $('fallback').hidden = true;
    $('manual').hidden = true;
    $('manual-text').value = '';
  }

  function revokeResult() {
    epoch++;
    if (applying || checkingUnchanged) worker.cancel();
    applying = false;
    checkingUnchanged = false;
    unchangedFailed = false;
    unchanged = null;
    restored = false;
    failed = false;
    result = null;
    showChanges.checked = false;
    review.cancelPlan();
    clearFallback();
    $('copy-status').textContent = '';
    $('result-preview').replaceChildren();
    $('result-format-note').textContent = '';
    $('review-feedback').textContent = '';
    renderText();
    renderFindings();
  }

  function setView(revision, fromRestore = false) {
    view = review.inspect(revision);
    restored = fromRestore;
    const snapshot = view;
    if (snapshot?.alignment?.status === 'aligned' && (snapshot.blocked || snapshot.result.status !== 'complete')) {
      formatStatus('Formatted preview available. Formatted copy is unavailable for this capture.', true);
    }
    const button = clean.cloneNode(false);
    button.textContent = 'Clean text';
    clean.replaceWith(button);
    clean = button;
    clean.addEventListener('click', event => {
      if (!event.isTrusted || !document.hasFocus() || navigator.userActivation?.isActive === false ||
          button !== clean || button.disabled || button.textContent !== 'Clean text' || !visible(button) ||
          !visible(scope) || scope.textContent !== cleanupScope || !snapshot || snapshot !== view || applying || checkingUnchanged || result) return;
      void cleanText(snapshot);
    });
    if (snapshot && (!snapshot.eligibleCount || fromRestore)) void prepareUnchanged(snapshot);
    renderText();
    renderFindings();
    update();
  }

  async function validatedRichPreview(draft, alignment, current) {
    const reply = await worker.request(draft.html);
    if (!current()) return null;
    if (reply.error || !verifyRichOutput(draft, alignment, reply.response)) throw new Error('Reparse refused');
    const fragment = verifiedPreview(window, reply.response.nodes);
    if (!fragment) throw new Error('Preview refused');
    return fragment;
  }

  async function prepareUnchanged(snapshot) {
    const token = epoch;
    const current = () => token === epoch && snapshot === view && session.current() === snapshot.revision;
    try {
      const draft = unchangedRichDraft(snapshot);
      if (!draft) return;
      checkingUnchanged = true;
      const fragment = await validatedRichPreview(draft, snapshot.alignment, current);
      if (!current()) return;
      $('result-preview').replaceChildren(fragment);
      $('result-format-note').textContent = 'Unchanged formatted output.';
      unchanged = Object.freeze({ plain: draft.plain, html: draft.html, view: snapshot });
      formatStatus('Original formatting verified for copy.');
    } catch {
      if (current()) {
        unchangedFailed = true;
        formatStatus('Formatted output is unavailable. The formatting could not be verified.', true);
      }
    } finally {
      if (current() && (checkingUnchanged || unchangedFailed)) {
        checkingUnchanged = false;
        renderText();
        update();
      }
    }
  }

  function resetPresentation(revision) {
    view = null;
    originalFormatted = false;
    comparison = 'plain';
    comparisonChosen = false;
    findingPage = 1;
    $('visualization').open = false;
    showInvisible.checked = false;
    showChanges.checked = false;
    $('original-preview').replaceChildren();
    $('original-format-note').textContent = '';
    const plain = revision?.capture.plain;
    originalPlain = plain?.length && plain.isWellFormed() ? plain : null;
    const size = plain == null ? '' : ` · ${characterCount(plain)} characters`;
    $('capture-status').textContent = !revision ? 'Ready for clipboard text.' :
      (revision.capture.html === null ? 'Plain text pasted' : 'Formatted clipboard content pasted') + size + '.';
    formatStatus(revision?.capture.html === null ? 'This paste supplied plain text only.' : '');
    renderText();
  }

  function formatStatus(message, refused = false) {
    $('format-status').textContent = message;
    $('format-status').classList.toggle('refusal', refused);
  }

  function importedPreview(revision, fragment) {
    if (revision.admission.status === 'refused') {
      formatStatus('Formatted cleanup is unavailable. The pasted formatting could not be safely read.', true);
      return;
    }
    const alignment = alignmentFor(revision);
    const aligned = alignment.status === 'aligned';
    formatStatus(aligned ? 'Formatting is available for supported cleanup.' :
      alignment.reason === 'flavor-mismatch' || alignment.reason === 'invalid-plain-flavor'
        ? 'Formatted cleanup is unavailable. The pasted text and formatting could not be matched.'
        : 'Formatted cleanup is unavailable. Some formatting could not be preserved safely.', !aligned);
    $('original-format-note').textContent = aligned ? '' : 'Limited preview. Some source details may be missing.';
    $('original-preview').replaceChildren(fragment);
    originalFormatted = true;
    if (!comparisonChosen) comparison = 'formatted';
  }

  async function inspect(revision, fromRestore = false) {
    const html = revision.capture.html;
    if (html === null) { setView(revision, fromRestore); return; }
    if (!html || htmlInputRefusal(html)) {
      formatStatus('Formatted cleanup is unavailable. The formatting is empty or exceeds a safe input limit.', true);
      setView(revision, fromRestore);
      return;
    }
    importing = true;
    formatStatus('Checking pasted formatting…');
    update();
    const reply = await worker.request(clipboardFragment(html));
    if (session.current() !== revision) return;
    importing = false;
    if (!reply.error) {
      try {
        const accepted = session.accept(revision, reply.response);
        const fragment = accepted.admission.status === 'admitted' ? verifiedPreview(window, accepted.admission.nodes) : null;
        if (accepted.admission.status === 'admitted' && !fragment) throw new Error('Secondary validation');
        importedPreview(accepted, fragment);
        setView(accepted, fromRestore);
        return;
      } catch {
        session.replace(revision.capture);
        $('original-preview').replaceChildren();
        originalFormatted = false;
      }
    }
    formatStatus('Formatted cleanup is unavailable. The formatting could not be verified.', true);
    setView(session.current(), fromRestore);
  }

  function reset() {
    worker.cancel();
    revokeResult();
    review.discard();
    importing = false;
    session.reset();
    $('intake').value = '';
    resetPresentation(null);
    setView(null);
  }

  $('intake').addEventListener('paste', event => {
    event.preventDefault();
    if (!event.isTrusted) return;
    reset();
    const data = event.clipboardData;
    const types = new Set(data?.types);
    const plain = types.has('text/plain');
    const rich = types.has('text/html');
    if (!plain && !rich) {
      $('capture-status').textContent = 'Paste refused. Copy plain or formatted text and try again.';
      update();
      return;
    }
    const capture = makeCapture(plain ? data.getData('text/plain') : null, rich ? data.getData('text/html') : null);
    if (!capture) {
      $('capture-status').textContent = 'Paste refused. This text exceeds the supported clipboard limit.';
      update();
      return;
    }
    const revision = session.replace(capture);
    resetPresentation(revision);
    void inspect(revision);
  });
  $('intake').addEventListener('input', () => { $('intake').value = ''; });
  document.addEventListener('dragover', event => event.preventDefault());
  document.addEventListener('drop', event => event.preventDefault());
  window.addEventListener('pagehide', reset);

  $('reset').addEventListener('click', event => {
    if (!event.isTrusted) return;
    reset();
    $('intake').focus();
    $('review-feedback').textContent = 'Session cleared.';
  });

  $('restore').addEventListener('click', event => {
    if (!event.isTrusted || $('restore').disabled) return;
    worker.cancel();
    revokeResult();
    const revision = session.restore();
    resetPresentation(revision);
    if (revision.admission) {
      try {
        const fragment = revision.admission.status === 'admitted' ? verifiedPreview(window, revision.admission.nodes) : null;
        if (revision.admission.status === 'admitted' && !fragment) throw new Error('Secondary validation');
        importedPreview(revision, fragment);
        setView(revision, true);
      } catch {
        formatStatus('Formatted cleanup is unavailable. The formatting could not be verified.', true);
        setView(session.replace(revision.capture), true);
      }
    } else void inspect(revision, true);
    $('original-title').focus({ preventScroll: true });
    $('review-feedback').textContent = 'Original restored.';
  });

  $('cancel-clean').addEventListener('click', event => {
    if (!event.isTrusted || !applying) return;
    revokeResult();
    setView(session.current());
    $('review-feedback').textContent = 'Cleanup canceled.';
    clean.focus();
  });

  async function cleanText(snapshot) {
    revokeResult();
    const prepared = review.authorizeWhole(snapshot);
    const token = epoch;
    try {
      if (!prepared.ok) throw new Error('Plan refused');
      const transaction = prepared.value;
      applying = true;
      update();
      const proposed = transform(review, transaction);
      if (!proposed.ok || !exactCleanedText(transaction.view.revision.capture.plain, proposed.draft.plain, transaction.plan.edits)) {
        throw new Error('Result refused');
      }
      const draft = proposed.draft;
      let fragment = null;
      if (draft.html !== null) {
        fragment = await validatedRichPreview(draft, transaction.view.alignment, () => epoch === token && review.current(transaction));
      }
      if (epoch !== token) return;
      if (!review.current(transaction)) throw new Error('Stale result');
      if (fragment) $('result-preview').replaceChildren(fragment);
      $('result-format-note').textContent = fragment ? 'Copy includes the full validated formatted result.' : '';
      result = Object.freeze({ plain: draft.plain, html: draft.html, transaction });
      renderFindings();
    } catch {
      if (epoch === token) {
        review.cancelPlan();
        $('result-preview').replaceChildren();
        result = null;
        failed = true;
      }
    } finally {
      if (epoch === token) {
        applying = false;
        renderText();
        update();
        if (result && (document.activeElement === clean || document.activeElement === document.body)) copy.focus({ preventScroll: true });
        else if (failed && (document.activeElement === clean || document.activeElement === document.body)) $('result-empty').focus({ preventScroll: true });
      }
    }
  }

  function activeOutput() {
    const current = output();
    if (result && !review.current(result.transaction)) return null;
    if (unchanged && (unchanged.view !== view || unchanged.view.revision !== session.current())) return null;
    return current;
  }

  function copyFailure(current, message) {
    $('copy-status').textContent = message;
    fallbackFor = current.identity;
    update();
  }

  async function copyCurrent(event) {
    const button = event.currentTarget;
    if (!event.isTrusted || button.disabled || !visible(button) || pendingWrite) return;
    const current = activeOutput();
    if (!current) return;
    clearFallback();
    $('copy-status').textContent = '';
    if (!document.hasFocus() || navigator.userActivation?.isActive === false) {
      copyFailure(current, 'Copy requires a focused window and an active gesture.');
      return;
    }
    const clipboard = navigator.clipboard;
    const rich = button === copy && current.html !== null;
    if (rich ? !clipboard?.write || typeof ClipboardItem !== 'function' : !clipboard?.writeText) {
      copyFailure(current, 'Clipboard copy is unavailable for this format.');
      return;
    }
    if (rich && typeof ClipboardItem.supports === 'function' &&
        (!ClipboardItem.supports('text/html') || !ClipboardItem.supports('text/plain'))) {
      copyFailure(current, 'The browser cannot write both clipboard formats.');
      return;
    }
    const token = epoch;
    pendingWrite = true;
    update();
    try {
      if (rich) await clipboard.write([new ClipboardItem({
        'text/plain': new Blob([current.plain], { type: 'text/plain' }),
        'text/html': new Blob([current.html], { type: 'text/html' }),
      })]);
      else await clipboard.writeText(current.plain);
      if (token === epoch) $('copy-status').textContent = rich
        ? current.identity === result ? 'Cleaned formatted text copied.' : 'Unchanged formatted text copied.'
        : current.identity === result ? 'Plain text copied after cleanup.' : 'Plain text copied unchanged.';
    } catch (error) {
      if (token === epoch) copyFailure(current, error?.name === 'NotAllowedError' ? 'Copy denied by the browser.' : 'Clipboard write failed.');
    } finally {
      pendingWrite = false;
      update();
    }
  }
  copy.addEventListener('click', copyCurrent);
  copyPlain.addEventListener('click', copyCurrent);

  $('select-manual').addEventListener('click', event => {
    if (!event.isTrusted || pendingWrite || !visible($('select-manual'))) return;
    const current = activeOutput();
    if (!current || fallbackFor !== current.identity) return;
    $('manual-text').value = current.plain;
    $('manual').hidden = false;
    $('manual-text').focus();
    $('manual-text').select();
  });
  update();
}
