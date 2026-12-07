import { htmlInputRefusal } from '../prototype/phase-2b/policy.mjs';
import { verifiedPreview } from '../prototype/phase-2b/detached.mjs';
import { clipboardFragment } from '../prototype/phase-2c/alignment.mjs';
import { createSession, flavorState, makeCapture } from '../prototype/phase-2c/session.mjs';
import { createReview } from '../prototype/phase-2c/review.mjs';
import { transform, verifyReparse } from '../prototype/phase-2c/transform.mjs';
import { createWorkerClient } from '../prototype/phase-2c/worker-client.mjs';
import { mountFindings } from './findings.mjs';
import { codePoint, excerpt, originalWindow, pageRange, readableText, reviewRange } from './presentation.mjs';
import { mountTheme } from './theme.mjs';

export function setup(workerBytes) {
  const $ = id => document.getElementById(id);
  const session = createSession();
  const review = createReview(session);
  const worker = createWorkerClient(workerBytes);
  const selected = new Set();
  const displayFindings = mountFindings($, selected,
    candidate => candidate === view && session.current() === view.revision,
    () => { closeGroup(); clearResult(); actions(); }, showFinding);
  let pendingWrite = false;
  let importing = false;
  let applying = false;
  let epoch = 0;
  let view = null;
  let result = null;
  let eligibleCount = 0;
  let displayedOriginalEnd = 0;
  let changePage = 1;
  let comparison = 'plain';
  let comparisonChosen = false;
  let originalFormatted = false;
  let resultRefusal = null;
  let navigation = null;
  let proposal = null;
  let confirmedScope = null;
  let groupProposal = null;
  const rangeObserver = new MutationObserver(() => { closeProposal(); actions(); });

  mountTheme($('theme'), document.documentElement);
  $('environment').textContent = `Scheme: ${location.protocol} | Secure context: ${isSecureContext ? 'yes' : 'no'}`;

  function originalPlain() {
    const plain = session.current()?.capture.plain;
    return plain?.length && plain.isWellFormed() ? plain : null;
  }

  function outputState() {
    if (applying) return ['Checking the cleaned text…', '', false];
    if (result) return [result.limited ? 'Cleanup complete for the confirmed range.' : 'Cleanup complete.', $('change-summary').textContent, false];
    if (resultRefusal) return ['Cleanup unavailable. The original text is unchanged.', '', true];
    if (importing) return ['Checking pasted formatting…', '', false];
    if (!session.current()) return ['Paste text to begin.', '', false];
    if (!view) return ['Inspect the original text to see what can be reviewed.', '', false];
    if (view.result.status !== 'complete') return ['Inspection stopped at the supported limit. Corrections are unavailable.', 'Unchanged', true];
    if (!originalPlain()) return ['The original text cannot be copied safely.', '', true];
    if (!view.findings.length) return ['No targeted Unicode characters detected. No changes required.', 'Unchanged', false];
    if (!eligibleCount) return [!confirmedScope && canPropose()
      ? 'Review the original text before choosing which changes to apply.'
      : 'No supported corrections are available for this text or range.', 'Unchanged', false];
    return ['Corrections are available in the confirmed range.', '', false];
  }

  function renderComparison() {
    $('view-formatted').disabled = !originalFormatted;
    for (const choice of ['formatted', 'plain']) {
      const tab = $('view-' + choice);
      tab.setAttribute('aria-selected', String(comparison === choice));
      tab.tabIndex = comparison === choice ? 0 : -1;
    }
    $('comparison').setAttribute('aria-labelledby', 'view-' + comparison);
    const plain = session.current()?.capture.plain;
    $('original-plain').hidden = comparison !== 'plain' || plain == null;
    $('original-format').hidden = comparison !== 'formatted' || !originalFormatted;
    $('result-plain').hidden = comparison !== 'plain' || !result;
    $('result-format').hidden = comparison !== 'formatted' || result?.html == null;
    const originalEmpty = $('original-empty');
    originalEmpty.hidden = !$('original-plain').hidden || !$('original-format').hidden;
    originalEmpty.textContent = !session.current() ? 'Pasted text will appear here.'
      : comparison === 'plain' ? 'This paste has no plain text.'
      : 'A formatted preview is unavailable. Select Plain text to inspect the captured text.';
  }

  function selectComparison(choice) {
    if (choice === 'formatted' && !originalFormatted) return;
    comparisonChosen = true;
    comparison = choice;
    actions();
  }
  for (const choice of ['formatted', 'plain']) {
    const tab = $('view-' + choice);
    tab.addEventListener('click', () => selectComparison(choice));
    tab.addEventListener('keydown', event => {
      if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
      event.preventDefault();
      const next = !originalFormatted || event.key === 'End' ? 'plain'
        : event.key === 'Home' || choice === 'plain' ? 'formatted' : 'plain';
      selectComparison(next);
      $('view-' + next).focus();
    });
  }

  function actions() {
    const hasPlain = originalPlain() !== null;
    const complete = view?.result.status === 'complete';
    $('scan').disabled = importing || session.current()?.capture.plain == null;
    $('attest').disabled = importing || $('profile').value !== 'prose' || !hasPlain;
    $('profile').disabled = importing;
    $('start').disabled = $('end').disabled = importing;
    $('apply').disabled = importing || applying || view?.result.status !== 'complete' || !selected.size;
    $('apply').hidden = !eligibleCount || !!result;
    $('restore').disabled = importing || !session.current();
    $('copy-original').disabled = $('select-original').disabled = pendingWrite || !hasPlain;
    const hasRichResult = result?.html != null;
    $('select-plain').disabled = pendingWrite || !result;
    $('copy-plain').disabled = pendingWrite || !result || hasRichResult;
    $('copy-plain-alternative').disabled = pendingWrite || !hasRichResult;
    $('copy-plain-alternative').hidden = !hasRichResult;
    $('copy-rich').disabled = pendingWrite || result?.html == null;
    $('copy-rich').hidden = result?.html == null;
    $('copy-plain').hidden = !result || hasRichResult;
    const copyUnchanged = hasPlain && !importing && !applying && !result &&
      (resultRefusal !== null || (view && (!complete || (!eligibleCount && (!canPropose() || confirmedScope !== null)))));
    $('copy-unchanged').hidden = !copyUnchanged;
    $('copy-unchanged').disabled = pendingWrite || !copyUnchanged;
    $('view-findings').hidden = !view?.findings.length;
    $('individual-review').hidden = !view?.findings.length;
    $('review-prose').hidden = !canPropose() || !!(proposal || groupProposal || result || applying) ||
      (confirmedScope !== null && !eligibleCount);
    $('apply-group').disabled = !groupProposal || importing || applying;
    $('write-pending').hidden = !pendingWrite;
    const applied = result?.transaction.plan.edits.length ?? 0;
    const partial = view && !complete ? ' (partial)' : '';
    $('metric-findings').textContent = view ? view.findings.length + partial : '—';
    $('metric-eligible').textContent = !view ? '—' : !complete ? 'Unavailable' :
      (!confirmedScope && canPropose() ? 'Review needed' : eligibleCount);
    $('metric-applied').textContent = view ? applied : '—';
    $('metric-preserved').textContent = view ? (view.findings.length - applied) + partial : '—';
    const [message, caption, refusal] = outputState();
    const status = $('result-empty');
    const text = result && comparison === 'formatted' && result.html === null
      ? message + ' Select Plain text to view this result.' : message;
    if (status.textContent !== text) status.textContent = text;
    status.classList.toggle('refusal', refusal);
    $('result-caption').textContent = caption;
    renderComparison();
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
    resultRefusal = null;
    clearManual();
    renderChanges(null);
    $('result-preview').replaceChildren();
    $('result-format').hidden = true;
    showExcerpt('result', null);
    $('result-technical').textContent = '';
    $('copy-status').textContent = '';
    $('review-feedback').textContent = '';
  }

  function clearScan() {
    clearResult();
    closeProposal();
    closeGroup();
    clearNavigation();
    view = null;
    eligibleCount = 0;
    selected.clear();
    displayFindings(null);
    $('scan-status').textContent = '';
  }

  function discardReview() {
    clearScan();
    review.discard();
    confirmedScope = null;
    $('attestation').textContent = '';
  }

  function showExcerpt(kind, text) {
    const display = excerpt(text ?? '');
    const { end } = display;
    const readable = $(kind + '-readable');
    const note = $(kind + '-note');
    const visible = text !== null;
    $(kind + '-diagnostics').hidden = !visible;
    $(kind + '-diagnostics').open = false;
    readable.textContent = display.readable;
    $(kind + '-text').textContent = visible ? display.diagnostic : '';
    note.textContent = visible ? 'Plain text · ' + (end < text.length ? 'excerpt ' : '') +
      'UTF-16 [0, ' + end.toLocaleString('en-US') + ')' + (end < text.length ? ' of ' + text.length.toLocaleString('en-US') : '') : '';
    return end;
  }

  function showFinding(scan, finding, trigger) {
    const revision = session.current();
    if (scan !== view || scan.revision !== revision) return;
    const text = revision.capture.plain;
    const window = originalWindow(text, finding);
    if (!window) return;
    closeProposal();
    navigation = { scan, finding, trigger: new WeakRef(trigger) };
    const mark = document.createElement('mark');
    mark.textContent = readableText(text.slice(finding.start, finding.end));
    const display = $('original-readable');
    display.replaceChildren(readableText(text.slice(window.start, finding.start)), mark,
      readableText(text.slice(finding.end, window.end)));
    $('original-note').textContent = `Original excerpt · UTF-16 [${window.start}, ${window.end}) of ${text.length}`;
    $('navigation-status').textContent = `Finding on line ${finding.line}, column ${finding.columnUtf16}.` +
      (finding.end > displayedOriginalEnd ? ' Outside the prose confirmation limit.' : '');
    $('original-navigation').hidden = false;
    selectComparison('plain');
    $('back-to-finding').focus();
    mark.scrollIntoView({block:'nearest'});
  }

  function clearNavigation() {
    if (!navigation) return;
    navigation = null;
    $('original-navigation').hidden = true;
    $('navigation-status').textContent = '';
    showExcerpt('original', session.current()?.capture.plain ?? null);
  }
  $('back-to-finding').addEventListener('click', event => {
    if (!event.isTrusted || navigation?.scan !== view || session.current() !== view?.revision) return;
    const trigger = navigation.trigger.deref();
    clearNavigation();
    closeProposal();
    actions();
    (trigger?.isConnected ? trigger : $('finding-search')).focus();
  });

  function canPropose() {
    return reviewable() &&
      (!navigation || navigation.finding.end < displayedOriginalEnd) &&
      view.findings.some(({ finding }) => finding.value === 0x00a0 && finding.start > 0 && finding.end < displayedOriginalEnd);
  }

  function reviewable() {
    const revision = session.current();
    return !importing && originalPlain() !== null && view?.revision === revision && view?.result.status === 'complete' &&
      ['inspect-only', 'prose'].includes($('profile').value) &&
      (revision.capture.html === null || revision.alignment?.status === 'aligned');
  }

  function closeProposal() {
    rangeObserver.disconnect();
    proposal = null;
    $('prose-proposal').hidden = true;
    $('prose-text').textContent = '';
    $('prose-range').textContent = '';
  }

  function presentProposal(start, end, trigger) {
    discardReview();
    scanCurrent();
    const revision = session.current();
    const plain = originalPlain();
    const range = plain !== null && end <= displayedOriginalEnd ? reviewRange(plain, start, end) : null;
    if (!range || !reviewable()) {
      $('attestation').textContent = 'Review refused. Choose a valid range in the first original excerpt with a complete, compatible inspection.';
      return;
    }
    const label = `Original UTF-16 [${start}, ${end})`;
    proposal = Object.freeze({ view, revision, profile: $('profile').value, trigger, ...range, label });
    $('prose-text').textContent = range.displayed;
    $('prose-range').textContent = label;
    $('prose-proposal').hidden = false;
    rangeObserver.observe($('prose-proposal'), { subtree: true, childList: true, characterData: true, attributes: true });
    actions();
    $('prose-title').focus();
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

  function alignmentMessage(message, refusal = false, explanation = '') {
    $('alignment').classList.toggle('refusal', refusal);
    $('alignment').textContent = message;
    $('format-status').classList.toggle('refusal', refusal);
    $('format-status').textContent = explanation;
  }

  function setCapture(revision) {
    $('original-preview').replaceChildren();
    originalFormatted = false;
    comparison = 'plain';
    comparisonChosen = false;
    $('individual-review').open = false;
    $('profile').value = 'inspect-only';
    $('start').value = '0';
    $('end').value = '';
    const plain = revision?.capture.plain ?? null;
    const html = revision?.capture.html ?? null;
    const describe = value => `${flavorState(value)}${value === null ? '' : ` (${value.length} UTF-16 units)`}`;
    $('capture-status').textContent = revision ? `Plain ${describe(plain)}. HTML ${describe(html)}.` : 'No paste captured.';
    $('capture-message').textContent = !revision ? 'Ready for clipboard text.' : html === null
      ? 'Plain text pasted.' : plain === null ? 'Formatted content pasted.' : 'Text and formatting pasted.';
    displayedOriginalEnd = showExcerpt('original', plain);
    alignmentMessage(revision && html === null ? 'Plain-only review is available.' : '', false,
      revision && html === null ? 'This paste supplied plain text only.' : '');
  }

  function importedPreview(revision, fragment) {
    const a = revision.admission;
    if (a.status === 'refused') {
      alignmentMessage(`HTML refused (${a.reason}). Rich editing unavailable.`, true,
        'Formatted cleanup is unavailable. The pasted formatting could not be safely read.');
      return;
    }
    const issues = Object.entries(a.issues).map(([kind, count]) => `${kind} (${count})`);
    if (a.exportWithheld) issues.push(a.exportWithheld);
    if (a.discardedTextUnits) issues.push(`${a.discardedTextUnits} discarded UTF-16 text units`);
    const alignment = revision.alignment;
    const decision = alignment.status === 'aligned' ? 'Exact alignment available.' : `Rich inspection only (${alignment.reason}).`;
    const wrapper = alignment.clipboardWrapperRemoved ? ' Recognized clipboard framing excluded from inspection.' : '';
    const aligned = alignment.status === 'aligned';
    const explanation = aligned ? 'The pasted formatting and plain text match.'
      : alignment.reason === 'flavor-mismatch' || alignment.reason === 'invalid-plain-flavor'
        ? 'Formatted cleanup is unavailable. The pasted text and formatting could not be matched.'
        : 'Formatted cleanup is unavailable. Some pasted formatting could not be preserved safely.';
    alignmentMessage(decision + wrapper + (issues.length ? ` Admission loss: ${issues.join(', ')}.` : ''), !aligned, explanation);
    $('original-format-note').textContent = aligned ? '' : 'Limited preview. Some source details may be missing.';
    $('original-preview').replaceChildren(fragment);
    originalFormatted = true;
    if (!comparisonChosen) comparison = 'formatted';
  }

  async function inspect(revision) {
    const { html } = revision.capture;
    if (html === null) return;
    const refused = htmlInputRefusal(html);
    if (html === '' || refused) {
      alignmentMessage(`Rich inspection only (${refused ?? 'empty-html'}).`, true,
        'Formatted cleanup is unavailable. The formatted clipboard data is empty or exceeds a safe input limit.');
      return;
    }
    importing = true;
    alignmentMessage('Inspecting HTML locally…', false, 'Checking pasted formatting…');
    actions();
    const reply = await worker.request(clipboardFragment(html));
    if (session.current() !== revision) return;
    importing = false;
    try {
      if (reply.error) {
        alignmentMessage(`HTML refused (${reply.error}). Rich editing unavailable.`, true,
          'Formatted cleanup is unavailable. The formatting could not be verified.');
        return;
      }
      const fragment = reply.response.status === 'admitted' ? verifiedPreview(window, reply.response.nodes) : null;
      if (reply.response.status === 'admitted' && !fragment) throw new Error('Secondary check failed');
      importedPreview(session.accept(revision, reply.response), fragment);
      scanCurrent();
    } catch {
      session.replace(revision.capture);
      $('original-preview').replaceChildren();
      originalFormatted = false;
      alignmentMessage('HTML refused (secondary-check). Rich editing unavailable.', true,
        'Formatted cleanup is unavailable. The formatting could not be verified.');
      scanCurrent();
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
      $('capture-message').textContent = $('capture-status').textContent;
      return;
    }
    const capture = makeCapture(types.has('text/plain') ? data.getData('text/plain') : null,
      types.has('text/html') ? data.getData('text/html') : null);
    if (!capture) {
      $('capture-status').textContent = 'Paste refused (capture-limit).';
      $('capture-message').textContent = 'Paste refused. This text exceeds the supported clipboard limit.';
      return;
    }
    const revision = session.replace(capture);
    setCapture(revision);
    void inspect(revision);
    scanCurrent();
  });
  $('intake').addEventListener('input', () => { $('intake').value = ''; });
  $('focus-intake').addEventListener('click', () => $('intake').focus());
  $('view-findings').addEventListener('click', event => {
    if (event.isTrusted) $('individual-review').open = true;
  });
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
    presentProposal($('start').valueAsNumber, $('end').valueAsNumber, 'attest');
  });

  $('review-prose').addEventListener('click', event => {
    if (!event.isTrusted || !canPropose()) return;
    presentProposal(0, displayedOriginalEnd, 'review-prose');
  });
  $('confirm-prose').addEventListener('click', event => {
    if (!event.isTrusted || !proposal) return;
    const { revision, start, end, displayed, label, profile, trigger } = proposal;
    const presented = ['prose-proposal', 'prose-text', 'prose-range', 'confirm-prose'].every(id =>
      $(id).checkVisibility({ visibilityProperty: true, opacityProperty: true }));
    const intact = !rangeObserver.takeRecords().length && $('prose-text').textContent === displayed &&
      $('prose-range').textContent === label && (trigger !== 'attest' ||
        ($('start').valueAsNumber === start && $('end').valueAsNumber === end));
    if (!presented || !intact || proposal.view !== view || revision !== session.current() ||
        profile !== $('profile').value || !reviewable() || end > displayedOriginalEnd ||
        reviewRange(revision.capture.plain, start, end)?.displayed !== displayed) {
      closeProposal();
      actions();
      return;
    }
    if (!review.attest(revision, start, end)) return;
    confirmedScope = Object.freeze({ revision, start, end });
    $('profile').value = 'prose';
    $('start').value = String(start);
    $('end').value = String(end);
    $('attestation').textContent = `Confirmed ordinary prose · UTF-16 [${start}, ${end}).`;
    scanCurrent();
    if (openGroup()) $('apply-group').focus();
    else $('result-empty').focus();
  });
  $('cancel-prose').addEventListener('click', event => {
    if (!event.isTrusted || !proposal) return;
    const trigger = proposal.trigger;
    closeProposal();
    actions();
    $(trigger).focus();
  });

  function scanCurrent() {
    clearScan();
    const scanned = review.scan(session.current(), $('profile').value);
    if (!scanned) { actions(); return; }
    view = scanned;
    eligibleCount = scanned.findings.reduce((count, row) => count + Number(row.selectable), 0);
    $('scan-status').textContent = `${scanned.result.findings.length} findings (${scanned.result.status}).` +
      (scanned.result.status !== 'complete' ? ' Partial scan. Corrections are unavailable.' :
        eligibleCount ? ' Corrections are available.' : ' No eligible corrections.');
    displayFindings(scanned);
    actions();
  }

  $('scan').addEventListener('click', event => {
    if (event.isTrusted && !$('scan').disabled) scanCurrent();
  });

  function selectableIds(scan) {
    return scan.findings.filter(row => row.selectable).map(row => row.finding.id);
  }

  function closeGroup() {
    groupProposal = null;
    $('group-proposal').hidden = true;
    $('group-summary').textContent = '';
  }

  function openGroup() {
    if (!reviewable() || confirmedScope?.revision !== view.revision || !eligibleCount) return false;
    const ids = Object.freeze(selectableIds(view));
    const { start, end, revision } = confirmedScope;
    const limited = start > 0 || end < revision.capture.plain.length;
    const summary = `Replace ${ids.length} eligible ${ids.length === 1 ? 'no-break space' : 'no-break spaces'} (U+00A0) ` +
      `with regular spaces (U+0020) in the ${limited ? 'confirmed portion' : 'confirmed text'} [${start}, ${end}). ` +
      `${view.findings.length - ids.length} other reported findings will be preserved. ` +
      'This includes all eligible findings in the confirmed range across every page and filter.';
    groupProposal = Object.freeze({ view, scope: confirmedScope, ids, summary });
    $('group-summary').textContent = summary;
    $('apply-group').textContent = `Apply ${ids.length} ${ids.length === 1 ? 'change' : 'changes'}`;
    $('group-proposal').hidden = false;
    actions();
    return true;
  }

  $('cancel-group').addEventListener('click', event => {
    if (!event.isTrusted || !groupProposal) return;
    discardReview();
    scanCurrent();
    $('review-prose').focus();
  });

  function applyRefusal(reason) {
    clearResult();
    resultRefusal = reason;
    $('result-technical').textContent = `Result refused (${reason}).`;
    actions();
  }

  async function applySelected(ids) {
    const scope = confirmedScope;
    closeGroup();
    clearResult();
    const prepared = review.prepare(view, ids);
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
        $('result-technical').textContent = 'Validating reviewed result…';
        const reply = await worker.request(draft.html);
        if (token !== epoch || !review.current(transaction)) return;
        if (reply.error || !verifyReparse(draft, reply.response)) return applyRefusal(reply.error ?? 'export-reparse');
        fragment = verifiedPreview(window, reply.response.nodes);
        if (!fragment) return applyRefusal('secondary-check');
      }
      if (token !== epoch || !review.current(transaction)) return;
      showExcerpt('result', draft.plain);
      $('result-technical').textContent = '';
      if (fragment) $('result-preview').replaceChildren(fragment);
      $('result-format').hidden = !fragment;
      const limited = scope.start > 0 || scope.end < scope.revision.capture.plain.length;
      result = Object.freeze({ plain: draft.plain, html: draft.html, transaction, limited });
      renderChanges(transaction.plan.edits);
      $('review-feedback').textContent = 'Reviewed result ready. ' + $('change-summary').textContent + '.';
    } catch {
      if (token === epoch) applyRefusal('result-validation');
    } finally {
      if (token === epoch) {
        applying = false;
        actions();
        if (result && (document.activeElement === document.body || ['apply', 'apply-group'].includes(document.activeElement.id))) {
          $(result.html === null ? 'copy-plain' : 'copy-rich').focus({ preventScroll: true });
        }
      }
    }
  }

  $('apply').addEventListener('click', event => {
    if (event.isTrusted && !$('apply').disabled && confirmedScope?.revision === session.current() &&
        $('profile').value === 'prose') void applySelected([...selected]);
  });

  $('apply-group').addEventListener('click', event => {
    if (!event.isTrusted || $('group-proposal').hidden || $('apply-group').disabled || !groupProposal) return;
    const current = groupProposal;
    if (!reviewable() || current.scope !== confirmedScope || current.view !== view ||
        current.scope.revision !== session.current() || $('profile').value !== 'prose' ||
        $('group-summary').textContent !== current.summary ||
        !$('group-summary').checkVisibility({ visibilityProperty: true, opacityProperty: true })) {
      closeGroup();
      actions();
      return;
    }
    const ids = selectableIds(view);
    if (ids.length !== current.ids.length || ids.some((id, index) => id !== current.ids[index])) {
      closeGroup();
      actions();
      return;
    }
    void applySelected(current.ids);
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
        alignmentMessage('HTML refused (secondary-check). Rich editing unavailable.', true,
          'Formatted cleanup is unavailable. The formatting could not be verified.');
      }
    } else if (restored.capture.html !== null) void inspect(restored);
    $('original-title').focus({ preventScroll: true });
    $('review-feedback').textContent = 'Original restored. Review selections cleared.';
    scanCurrent();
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
  $('copy-plain-alternative').addEventListener('click', event => { void write(event, 'plain'); });
  $('copy-unchanged').addEventListener('click', event => {
    if (!$('copy-unchanged').disabled) void write(event, 'original');
  });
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
