import { character, findingDecision, matchingIndices, pageRange } from './presentation.mjs';

export function mountFindings(byId, selected, active, changed, navigate) {
  const root = byId('findings');
  const search = byId('finding-search');
  const filter = byId('finding-filter');
  const jump = byId('finding-page');
  const previous = byId('finding-prev');
  const next = byId('finding-next');
  let scan = null;
  let matches = null;
  let page = 1;
  let pages = 1;
  let rows = new WeakMap();
  let jumps = new WeakMap();
  let visible = new Set();

  function selectionStatus() {
    let visibleSelected = 0;
    for (const id of visible) if (selected.has(id)) visibleSelected++;
    const hidden = selected.size - visibleSelected;
    byId('selection-status').textContent = selected.size + ' selected · ' + hidden + ' outside this page.';
    byId('clear-selection').disabled = selected.size === 0;
  }

  function render() {
    rows = new WeakMap();
    jumps = new WeakMap();
    visible = new Set();
    const findings = scan?.findings ?? [];
    const total = matches?.length ?? findings.length;
    const range = pageRange(total, page);
    ({ page, pages } = range);
    byId('findings-box').hidden = findings.length === 0;
    jump.value = String(page);
    jump.max = String(pages);
    jump.disabled = pages === 1;
    byId('finding-go').disabled = pages === 1;
    previous.setAttribute('aria-disabled', String(page === 1));
    next.setAttribute('aria-disabled', String(page === pages));
    byId('finding-pages').hidden = pages === 1;
    byId('page-status').textContent = total
      ? 'Showing ' + (range.start + 1) + '–' + range.end + ' of ' + total + ' matching · ' + findings.length +
        ' total · Page ' + page + ' of ' + pages + '.'
      : 'Zero matches · ' + findings.length + ' total.';
    selectionStatusAfterRows(findings, range);
  }

  function selectionStatusAfterRows(findings, range) {
    const fragment = document.createDocumentFragment();
    for (let index = range.start; index < range.end; index++) {
      const rowIndex = matches?.[index] ?? index;
      const item = findings[rowIndex];
      const { finding, selectable } = item;
      const data = character(finding);
      const row = document.createElement('li');
      const label = document.createElement('label');
      const input = document.createElement('input');
      const name = document.createElement('span');
      const detail = document.createElement('details');
      const summary = document.createElement('summary');
      const explanation = document.createElement('p');
      const position = document.createElement('span');
      const show = document.createElement('button');
      input.type = 'checkbox';
      input.disabled = !selectable;
      input.checked = selected.has(finding.id);
      rows.set(input, rowIndex);
      visible.add(finding.id);
      name.className = 'finding-name';
      name.textContent = data.point + ' ' + data.name;
      position.className = 'finding-position';
      position.textContent = ' · Line ' + finding.line + ', column ' + finding.columnUtf16;
      label.append(input, name, position);
      summary.textContent = 'Character details';
      summary.setAttribute('aria-label','Character details on line ' + finding.line + ', column ' + finding.columnUtf16);
      explanation.textContent = data.reason;
      show.type = 'button';
      show.textContent = 'Show in original';
      show.setAttribute('aria-label', 'Show in original, line ' + finding.line + ', column ' + finding.columnUtf16);
      jumps.set(show, rowIndex);
      detail.append(summary, explanation, show);
      const metadata = document.createElement('p');
      metadata.id = 'finding-position-' + rowIndex;
      input.setAttribute('aria-describedby', metadata.id);
      metadata.className = 'finding-meta';
      metadata.textContent = 'UTF-16 [' + finding.start + ', ' + finding.end + ') · ' + data.category + ' (' +
        finding.generalCategory + ') · ' + findingDecision(item, scan.result.status);
      row.append(label, metadata, detail);
      fragment.append(row);
    }
    root.replaceChildren(fragment);
    selectionStatus();
  }

  function refilter() {
    if (!scan || !active(scan)) return;
    matches = matchingIndices(scan.findings, search.value, filter.value);
    page = 1;
    render();
  }

  function go(target) {
    if (!scan || !active(scan) || target === page || !Number.isSafeInteger(target) || target < 1 || target > pages) return;
    page = target;
    render();
    if (document.activeElement === jump || document.activeElement === byId('finding-go') ||
        document.activeElement === previous || document.activeElement === next) return;
    byId('page-status').focus({ preventScroll: true });
  }

  search.addEventListener('input', refilter);
  filter.addEventListener('change', refilter);
  previous.addEventListener('click', event => { if (event.isTrusted) go(page - 1); });
  next.addEventListener('click', event => { if (event.isTrusted) go(page + 1); });
  byId('finding-go').addEventListener('click', event => { if (event.isTrusted) go(jump.valueAsNumber); });
  jump.addEventListener('keydown', event => { if (event.isTrusted && event.key === 'Enter') go(jump.valueAsNumber); });
  root.addEventListener('change', event => {
    if (!event.isTrusted || !scan || !active(scan) || !root.contains(event.target)) return;
    const input = event.target;
    const row = scan.findings[rows.get(input)];
    if (!row?.selectable || input.disabled) return;
    if (input.checked) selected.add(row.finding.id);
    else selected.delete(row.finding.id);
    selectionStatus();
    changed();
  });
  root.addEventListener('click', event => {
    if (!event.isTrusted || !scan || !active(scan) || !root.contains(event.target)) return;
    const index = jumps.get(event.target);
    const item = scan.findings[index];
    if (item) navigate(scan, item.finding, event.target);
  });
  byId('clear-selection').addEventListener('click', event => {
    if (!event.isTrusted || !scan || !active(scan) || !selected.size) return;
    selected.clear();
    search.focus({ preventScroll: true });
    render();
    changed();
  });

  return newScan => {
    scan = newScan;
    matches = null;
    page = 1;
    search.value = '';
    filter.value = 'all';
    render();
  };
}
