import { admitHtml } from './admission.mjs';

self.addEventListener('message', (event) => {
  try {
    self.postMessage(admitHtml(event.data));
  } catch {
    self.postMessage({ status: 'refused', reason: 'parser-error' });
  }
}, { once: true });
