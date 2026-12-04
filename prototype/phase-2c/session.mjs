import { align } from './alignment.mjs';
import { validateWorkerResponse } from '../phase-2b/response.mjs';

export const captureLimit = 2 * 1024 * 1024;
const id = () => Object.freeze({});

export function flavorState(value) {
  if (value === null) return 'absent';
  if (!value.isWellFormed()) return 'malformed';
  return value.length ? 'present' : 'empty';
}

export function makeCapture(plain, html) {
  if (![plain, html].every(value => value === null || typeof value === 'string')) throw new TypeError('Invalid clipboard flavor');
  if ((plain?.length ?? 0) + (html?.length ?? 0) > captureLimit) return null;
  return Object.freeze({ plain, html });
}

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
