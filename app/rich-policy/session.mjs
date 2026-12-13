import { align } from '../../prototype/phase-2c/alignment.mjs';
import { validateWorkerResponse } from './response.mjs';

import { makeCapture } from '../../prototype/phase-2c/session.mjs';
const id = () => Object.freeze({});

function freezeData(value) {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) freezeData(child);
    Object.freeze(value);
  }
  return value;
}

export function createSession() {
  let current = null;

  function install(capture, admission = null) {
    current = Object.freeze({ id: id(), capture, admission, alignment: admission ? align(capture, admission) : null });
    return current;
  }

  return {
    replace(capture) {
      const owned = makeCapture(capture.plain, capture.html);
      if (owned) return install(owned);
      current = null;
      return null;
    },
    current() { return current; },
    accept(revision, reply) {
      if (current !== revision || !validateWorkerResponse(reply)) return null;
      const admission = freezeData(structuredClone(reply));
      current = Object.freeze({ ...revision, admission, alignment: align(revision.capture, admission) });
      return current;
    },
    restore() { return current && install(current.capture, current.admission); },
    reset() { current = null; },
  };
}
