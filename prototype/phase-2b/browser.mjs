import { verifiedPreview } from './detached.mjs';
import { htmlInputRefusal, limits } from './policy.mjs';
import { validateWorkerResponse } from './response.mjs';

export function setup(workerSource) {
  const preview = document.getElementById('safe-preview');
  const state = document.getElementById('admission-state');
  const loss = document.getElementById('admission-loss');
  const serialized = document.getElementById('export-diagnostic');
  const idle = 'No HTML submitted for inspection.';
  let active = null;
  let urlForPolicy = null;
  let workerPolicy = null;
  let workerPolicyUnavailable = false;
  if (window.trustedTypes) {
    try {
      workerPolicy = window.trustedTypes.createPolicy('glyphmendry-parser-worker', {
        createScriptURL(value) {
          if (value !== urlForPolicy || urlForPolicy === null) throw new TypeError('Worker URL not issued by this build');
          urlForPolicy = null;
          return value;
        },
      });
    } catch {
      workerPolicyUnavailable = true;
    }
  }

  function dispose(job) {
    if (!job || active !== job) return;
    active = null;
    clearTimeout(job.deadline);
    try {
      job.worker.onmessage = null;
      job.worker.onerror = null;
      job.worker.onmessageerror = null;
      job.worker.terminate();
    } finally {
      URL.revokeObjectURL(job.url);
    }
  }

  function clear() {
    dispose(active);
    preview.textContent = '';
    serialized.replaceChildren();
    loss.replaceChildren();
    state.textContent = idle;
  }

  function refuse(reason) {
    clear();
    state.textContent = `HTML refused (${reason}). No preview or export was retained.`;
  }

  function receive(job, result) {
    if (active !== job) return;
    let valid = false;
    try {
      valid = validateWorkerResponse(result);
    } catch {
      // Uninspectable response data is handled as invalid.
    }
    if (!valid) {
      refuse('worker-response-invalid');
      return;
    }
    if (result.status === 'refused') {
      refuse(result.reason);
      return;
    }
    let safe, lossText, excerpt;
    try {
      safe = verifiedPreview(window, result.nodes);
      const details = Object.entries(result.issues).map(([kind, count]) => `${kind}: ${count}`);
      if (result.discardedTextUnits) details.push(`Discarded subtree text: ${result.discardedTextUnits} UTF-16 units`);
      if (result.exportWithheld) details.push(`Export withheld (${result.exportWithheld})`);
      lossText = details.length ? details.join(' · ') : 'No loss in the supported subset.';
      const html = result.exportHtml ?? '';
      excerpt = html.length > 4096 ? `${html.slice(0, 4096)}\n[Diagnostic excerpt.]` : html;
    } catch {
      refuse('secondary-check');
      return;
    }
    if (active !== job) return;
    if (!safe) {
      refuse('secondary-check');
      return;
    }
    try {
      dispose(job);
      loss.textContent = lossText;
      serialized.textContent = excerpt;
      preview.replaceChildren(safe);
      state.textContent = 'HTML admitted to the inert preview.';
    } catch {
      refuse('publication-error');
    }
  }

  function start(html) {
    if (workerPolicyUnavailable) {
      refuse('worker-policy-unavailable');
      return;
    }
    let url = null;
    try {
      url = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }));
      let trustedUrl = url;
      if (workerPolicy) {
        urlForPolicy = url;
        try {
          trustedUrl = workerPolicy.createScriptURL(url);
        } finally {
          urlForPolicy = null;
        }
      }
      const worker = new Worker(trustedUrl);
      const job = { url, worker, deadline: 0 };
      active = job;
      job.deadline = setTimeout(() => { if (active === job) refuse('parser-deadline'); }, limits.deadlineMs);
      worker.onmessage = event => receive(job, event.data);
      worker.onerror = worker.onmessageerror = () => { if (active === job) refuse('parser-worker'); };
      worker.postMessage(html);
    } catch {
      if (url !== null && active?.url !== url) URL.revokeObjectURL(url);
      refuse('worker-unavailable');
    }
  }

  return capture => {
    clear();
    if (!capture) return;
    if (capture.html === null || capture.html === '') {
      state.textContent = capture.html === null ? 'HTML flavor absent.' : 'HTML flavor present and empty.';
      return;
    }
    const reason = htmlInputRefusal(capture.html);
    if (reason) {
      refuse(reason);
      return;
    }
    state.textContent = 'Inspecting HTML locally…';
    start(capture.html);
  };
}
