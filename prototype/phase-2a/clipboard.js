(() => {
  'use strict';

  const specimen = /* PACKAGED_SPECIMEN */ null;
  const inspectCapture = /* PACKAGED_CAPTURE_HANDLER */ null;
  const captureLimit = 2 * 1024 * 1024;
  const diagnosticLimit = 4096;
  const get = (id) => document.getElementById(id);
  const intake = get('intake');
  const captureStatus = get('capture');
  const copyStatus = get('copy-status');
  const pendingStatus = get('write-pending');
  const copyPlain = get('copy-plain');
  const copyRich = get('copy-rich');
  const selectPlain = get('select-plain');
  const selectSpecimen = get('select-specimen');
  const manual = get('manual');
  const manualText = get('manual-text');
  const plainDiagnostic = get('plain-diagnostic');
  const htmlDiagnostic = get('html-diagnostic');
  let capture = null;
  let pending = false;
  let revision = 0;

  get('environment').textContent = `Scheme: ${location.protocol} | Secure context: ${isSecureContext ? 'yes' : 'no'}`;

  function usablePlain() {
    return typeof capture?.plain === 'string' && capture.plain.length > 0 && capture.plain.isWellFormed();
  }

  function refreshActions() {
    copyPlain.disabled = pending || !usablePlain();
    copyRich.disabled = pending;
    selectPlain.disabled = pending || !usablePlain();
    selectSpecimen.disabled = pending;
    pendingStatus.hidden = !pending;
    pendingStatus.textContent = pending ? 'Clipboard write pending…' : '';
  }

  function hideManual() {
    manualText.value = '';
    manual.hidden = true;
  }

  function reset() {
    revision += 1;
    capture = null;
    inspectCapture?.(null);
    intake.value = '';
    hideManual();
    plainDiagnostic.textContent = '';
    htmlDiagnostic.textContent = '';
    captureStatus.textContent = 'No paste captured.';
    copyStatus.textContent = 'No copy requested.';
    refreshActions();
  }

  function describe(value) {
    if (value === null) return 'Absent';
    if (value.length === 0) return 'Present, empty (0 UTF-16 units)';
    const integrity = value.isWellFormed() ? '' : ', contains isolated UTF-16 surrogates';
    return `Present (${value.length} UTF-16 units${integrity})`;
  }

  function diagnostic(value) {
    if (value === null) return 'Absent';
    const escaped = JSON.stringify(value.slice(0, diagnosticLimit)).replace(
      /[\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g,
      (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
    );
    return value.length > diagnosticLimit ? `${escaped}\n[Diagnostic limited to the first ${diagnosticLimit} UTF-16 units.]` : escaped;
  }

  intake.addEventListener('paste', (event) => {
    event.preventDefault();
    reset();
    const data = event.clipboardData;
    if (!data) {
      captureStatus.textContent = 'The paste event supplied no clipboard data.';
      return;
    }
    const types = new Set(data.types);
    const plain = types.has('text/plain') ? data.getData('text/plain') : null;
    const html = types.has('text/html') ? data.getData('text/html') : null;
    const size = (plain?.length ?? 0) + (html?.length ?? 0);
    if (size > captureLimit) {
      captureStatus.textContent = `Paste exceeds the ${captureLimit}-unit capture limit. The payload was discarded.`;
      return;
    }
    capture = Object.freeze({ plain, html });
    plainDiagnostic.textContent = diagnostic(plain);
    htmlDiagnostic.textContent = diagnostic(html);
    captureStatus.textContent = `text/plain: ${describe(plain)}. text/html: ${describe(html)}. Flavors are shown independently.`;
    inspectCapture?.(capture);
    refreshActions();
  });

  intake.addEventListener('input', () => { intake.value = ''; });
  document.addEventListener('dragover', (event) => event.preventDefault());
  document.addEventListener('drop', (event) => event.preventDefault());
  window.addEventListener('pagehide', reset);
  get('reset').addEventListener('click', reset);

  function selectText(event, text) {
    if (!event.isTrusted || pending || text === null) return;
    manualText.value = text;
    manual.hidden = false;
    manualText.focus();
    manualText.select();
    copyStatus.textContent = 'Text selected for manual copy. Nothing was written. Manual selection can normalize line endings.';
  }

  selectPlain.addEventListener('click', (event) => selectText(event, usablePlain() ? capture.plain : null));
  selectSpecimen.addEventListener('click', (event) => selectText(event, specimen.plain));

  async function write(event, rich) {
    if (!event.isTrusted || pending || (!rich && !usablePlain())) return;
    const fallback = rich ? 'Select synthetic plain text.' : 'Select captured plain text.';
    if (!document.hasFocus() || navigator.userActivation?.isActive === false) {
      copyStatus.textContent = `Copy requires a focused window and an active gesture. ${fallback}`;
      return;
    }
    const clipboard = navigator.clipboard;
    if (rich ? !clipboard?.write || typeof ClipboardItem !== 'function' : !clipboard?.writeText) {
      copyStatus.textContent = `Clipboard API unavailable for this action. ${fallback}`;
      return;
    }
    if (rich && typeof ClipboardItem.supports === 'function' && !ClipboardItem.supports('text/html')) {
      copyStatus.textContent = `HTML clipboard MIME type unavailable. ${fallback}`;
      return;
    }

    const requestedRevision = ++revision;
    pending = true;
    hideManual();
    copyStatus.textContent = '';
    refreshActions();
    try {
      const writing = rich
        ? clipboard.write([new ClipboardItem({
          'text/plain': new Blob([specimen.plain], { type: 'text/plain' }),
          'text/html': new Blob([specimen.html], { type: 'text/html' }),
        })])
        : clipboard.writeText(capture.plain);
      await writing;
      if (requestedRevision === revision) {
        copyStatus.textContent = rich ? 'Synthetic rich specimen copied.' : 'Captured plain text copied.';
      }
    } catch (error) {
      if (requestedRevision === revision) {
        const reason = error?.name === 'NotAllowedError' ? 'Copy denied by the browser.' : 'Clipboard write failed.';
        copyStatus.textContent = `${reason} ${fallback}`;
      }
    } finally {
      pending = false;
      refreshActions();
    }
  }

  copyPlain.addEventListener('click', (event) => { void write(event, false); });
  copyRich.addEventListener('click', (event) => { void write(event, true); });
})();
