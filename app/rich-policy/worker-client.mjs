import { limits } from '../../prototype/phase-2b/policy.mjs';
import { readWorkerResult } from './response.mjs';

export function createWorkerClient(source) {
  let allowedUrl = null;
  let policy = null;
  let policyFailed = false;
  let active = null;
  if (window.trustedTypes) {
    try {
      policy = window.trustedTypes.createPolicy('glyphmendry-parser-worker', {
        createScriptURL(value) {
          if (!allowedUrl || value !== allowedUrl) throw new TypeError('Unissued worker URL');
          allowedUrl = null;
          return value;
        },
      });
    } catch {
      policyFailed = true;
    }
  }

  function settle(job, reply) {
    if (active !== job) return;
    active = null;
    clearTimeout(job.timer);
    try {
      if (job.worker) {
        job.worker.onmessage = job.worker.onerror = job.worker.onmessageerror = null;
        job.worker.terminate();
      }
    } finally {
      if (job.url !== null) URL.revokeObjectURL(job.url);
      job.resolve(reply);
    }
  }

  function cancel() {
    if (active) settle(active, { error: 'evaluation-cancelled' });
  }

  return {
    cancel,
    request(html) {
      cancel();
      if (policyFailed) return Promise.resolve({ error: 'worker-policy-unavailable' });
      return new Promise(resolve => {
        const job = { resolve, url: null, worker: null, timer: 0 };
        active = job;
        try {
          job.url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
          allowedUrl = job.url;
          try {
            job.worker = new Worker(policy ? policy.createScriptURL(job.url) : job.url);
          } finally {
            allowedUrl = null;
          }
          job.worker.onmessage = event => {
            if (active !== job) return;
            let reply = { error: 'worker-response-invalid' };
            try {
              const response = readWorkerResult(event.data);
              if (response) reply = { response };
            } catch {
              // Unexpected response structures are refused with the same controlled status.
            }
            settle(job, reply);
          };
          job.worker.onerror = job.worker.onmessageerror = () => settle(job, { error: 'parser-worker' });
          job.timer = setTimeout(() => settle(job, { error: 'parser-deadline' }), limits.deadlineMs);
          job.worker.postMessage(html);
        } catch {
          settle(job, { error: 'worker-unavailable' });
        }
      });
    },
  };
}
