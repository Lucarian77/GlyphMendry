import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const evidence = fileURLToPath(new URL('../.local-review/', import.meta.url));

export async function startBrowser(executable) {
  await mkdir(evidence, { recursive: true });
  const reviewDir = await realpath(evidence);
  const workspace = await realpath(dirname(resolve(evidence)));
  if (reviewDir !== resolve(workspace, '.local-review')) throw new Error('Unexpected review directory');
  const profile = await mkdtemp(resolve(reviewDir, 'phase2a-profile-'));
  const child = spawn(executable, [
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-pipe',
    `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  const exited = once(child, 'exit');
  void exited.catch(() => {}); // The launch failure is surfaced by commands on the owned pipe.
  child.stderr.resume();
  let nextId = 0;
  let input = Buffer.alloc(0);
  const pending = new Map();
  const events = [];
  const monitoredWorkers = new Map();
  const monitoredParents = new Set();
  const workerProbes = new Map();
  const monitorFailures = [];

  function failCommands(error) {
    for (const waiter of pending.values()) {
      clearTimeout(waiter.timer);
      waiter.reject(error);
    }
    pending.clear();
  }

  child.on('error', failCommands);
  child.on('exit', () => failCommands(new Error('Browser exited')));
  child.stdio[3].on('error', failCommands);
  child.stdio[4].on('data', (chunk) => {
    input = Buffer.concat([input, chunk]);
    for (let end = input.indexOf(0); end >= 0; end = input.indexOf(0)) {
      const message = JSON.parse(input.subarray(0, end).toString('utf8'));
      input = input.subarray(end + 1);
      if (!message.id) {
        if (message.method === 'Target.attachedToTarget' && monitoredParents.has(message.sessionId)) {
          const workerSession = message.params.sessionId;
          monitoredWorkers.set(workerSession, message.sessionId);
          void observeWorker(workerSession, workerProbes.get(message.sessionId));
        }
        if (['Network.requestWillBeSent', 'Network.loadingFailed', 'Page.frameNavigated', 'Log.entryAdded'].includes(message.method)) {
          events.push(message);
        }
        continue;
      }
      const waiter = pending.get(message.id);
      if (!waiter) continue;
      pending.delete(message.id);
      clearTimeout(waiter.timer);
      if (message.error) waiter.reject(new Error(`${waiter.method}: ${message.error.message}`));
      else waiter.resolve(message.result);
    }
  });

  function send(method, params = {}, sessionId) {
    return new Promise((resolveCommand, reject) => {
      const id = ++nextId;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timed out: ${method}`));
      }, 8000);
      pending.set(id, { method, resolve: resolveCommand, reject, timer });
      child.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
    });
  }

  async function observeWorker(sessionId, probe) {
    try {
      await send('Network.enable', {}, sessionId);
      await send('Log.enable', {}, sessionId);
    } catch (error) {
      monitorFailures.push(error.message);
    } finally {
      await send('Runtime.runIfWaitingForDebugger', {}, sessionId).catch(error => monitorFailures.push(error.message));
    }
    if (probe) {
      await probe((method, params) => send(method, params, sessionId)).catch(error => monitorFailures.push(error.message));
    }
  }

  async function tab({ workers = false, workerProbe } = {}) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const call = (method, params) => send(method, params, sessionId);
    await call('Page.enable');
    await call('Network.enable');
    if (workers) {
      monitoredParents.add(sessionId);
      if (workerProbe) workerProbes.set(sessionId, workerProbe);
      await call('Log.enable');
      await call('Target.setAutoAttach', {
        autoAttach: true, waitForDebuggerOnStart: true, flatten: true,
        filter: [{ type: 'worker', exclude: false }, { exclude: true }],
      });
    }
    return {
      call,
      events: () => events.filter((entry) => entry.sessionId === sessionId || monitoredWorkers.get(entry.sessionId) === sessionId),
      workers: () => ({ count: [...monitoredWorkers.values()].filter(parent => parent === sessionId).length, monitorFailures: [...monitorFailures] }),
      async evaluate(expression) {
        const answer = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (answer.exceptionDetails) throw new Error(answer.exceptionDetails.text);
        return answer.result.value;
      },
    };
  }

  async function close() {
    if (child.exitCode === null) {
      await send('Browser.close').catch(() => {});
      if (child.exitCode === null) {
        try {
          await once(child, 'exit', { signal: AbortSignal.timeout(5000) });
        } catch {
          child.kill();
          await exited.catch(() => {});
        }
      }
    }
    if (!(await realpath(profile)).startsWith(reviewDir + sep + 'phase2a-profile-')) {
      throw new Error('Unexpected profile location');
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 150 });
  }

  try {
    const version = await send('Browser.getVersion');
    return { send, tab, close, version };
  } catch (error) {
    await close();
    throw error;
  }
}
