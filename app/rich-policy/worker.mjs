import { admitHtml } from './admission.mjs';
import { policyIdentity } from './styles.mjs';

self.addEventListener('message', (event) => {
  try {
    self.postMessage({ policy: policyIdentity, result: admitHtml(event.data) });
  } catch {
    self.postMessage({ policy: policyIdentity, result: { status: 'refused', reason: 'parser-error' } });
  }
}, { once: true });
