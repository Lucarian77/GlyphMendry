import assert from 'node:assert/strict';
import { arch, cpus, totalmem } from 'node:os';
import { performance } from 'node:perf_hooks';
import { createRevision, limits, scan } from '../src/core/unicode/index.ts';

const runs = 20;
const warmups = 3;
const size = 5 * 1024 ** 2;
const ascii = 'The next line is synthetic.\r\n';
const mixed = 'Un café, 한글 😀\r\n';
const dense = 'a\u00a0b ';

function bytesOf(text, bytes) {
  const repeat = Math.floor(bytes / Buffer.byteLength(text));
  return text.repeat(repeat) + 'x'.repeat(bytes % Buffer.byteLength(text));
}

const scenarios = [
  { name: 'ordinary-ascii-5mib', text: bytesOf(ascii, size), status: 'complete' },
  { name: 'ordinary-mixed-5mib', text: bytesOf(mixed, size), status: 'complete' },
  { name: 'finding-dense-5mib', text: bytesOf(dense, size), status: 'finding-limit' },
  { name: 'input-limit-ascii', text: 'x'.repeat(limits.inputCodeUnits + 1), status: 'input-limit' },
];
const percentile = (values, fraction) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * fraction) - 1];
const rounded = (value) => Math.round(value * 1000) / 1000;

console.log(JSON.stringify({
  node: process.version, platform: process.platform, arch: arch(), logicalCpus: cpus().length,
  ramGiB: rounded(totalmem() / 1024 ** 3), runs, warmups,
  timing: 'scan only, performance.now', memory: 'after minus before scan; result retained for sample; not a peak measurement',
}));

for (const { name, text, status } of scenarios) {
  const bytes = Buffer.byteLength(text, 'utf8');
  const revision = createRevision(text);
  for (let i = 0; i < warmups; i += 1) assert.equal(scan(revision).status, status);
  const times = [];
  const heap = [];
  const rss = [];
  let last;
  for (let i = 0; i < runs; i += 1) {
    last = undefined;
    globalThis.gc();
    const before = process.memoryUsage();
    const start = performance.now();
    last = scan(revision);
    const elapsed = performance.now() - start;
    const after = process.memoryUsage();
    assert.equal(last.status, status);
    times.push(elapsed);
    heap.push(after.heapUsed - before.heapUsed);
    rss.push(after.rss - before.rss);
  }
  console.log(JSON.stringify({
    name, utf8Bytes: bytes, utf16CodeUnits: text.length, status, scannedCodeUnits: last.scannedCodeUnits,
    findings: last.findings.length, medianMs: rounded(percentile(times, 0.5)), p95Ms: rounded(percentile(times, 0.95)),
    maxMs: rounded(Math.max(...times)), p95HeapDeltaMiB: rounded(percentile(heap, 0.95) / 1024 ** 2),
    p95RssDeltaMiB: rounded(percentile(rss, 0.95) / 1024 ** 2),
  }));
}
