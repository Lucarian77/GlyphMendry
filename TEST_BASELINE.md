# Phase 1 test baseline

Windows 11 Pro x64 build 26300, Node 24.22.3, npm 11.19.1, TypeScript 6.0.3. This Node build reports Unicode 17.0 and ICU 78.3. The engine uses Unicode 18.0.0 catalogue data independently of those runtime versions.

| Command | Phase 1 result |
|---|---|
| `npm ci --ignore-scripts --no-audit --no-fund --no-update-notifier` | Exit 0. One development package installed with hooks disabled. |
| `npm run unicode:verify` | Exit 0. Three input hash checks and exact regenerated output matched. |
| `npm run typecheck` | Exit 0. Strict no-emit TypeScript check. |
| `npm test` and `npm run test:coverage` | 72 tests. No final failures, skips, cancellations, or todos. |
| `npm run build` | Exit 0. Emits ESM and declarations. An emitted-module NBSP smoke check passed. |
| `npm audit --json --registry=https://registry.npmjs.org/ --no-update-notifier` | Exit 0. Zero reported vulnerabilities in the resolved tree. |
| `npm run benchmark` | Exit 0. The results below describe the synchronous core scan. |

Node's V8-backed coverage includes the three authored behavioral modules `catalogue.ts`, `context.ts` and `engine.ts`. Aggregate coverage is 100% lines, 98.76% branches, and 100% functions. Generated data, the re-export entry point, scripts and tests are excluded from these percentages. Guard branches in reviewed trusted-state paths remain unexercised. The input policy is tested directly and at the public plan boundary.

The synthetic cases include exact findings and UTF-16 spans for every rule, all 20 comparison values, multilingual no-edit preservation, adjacent and protected prose cases, conflicting and stale plans, and work limits. Deterministic generated seeds `0x6d656e64` and `0x474c5950` run 300 cases each and check exact output code units, deterministic plans, and absence of a second effect for applied positions.

## Preliminary scan measurements

20 measured runs after three warmups per specimen. Development host had 32 logical processors and 31.9 GiB RAM. Time is scan-only wall clock. Memory is the p95 of immediately sampled process deltas around the scan, with the result retained for sampling and a forced GC before each run. These samples exclude source creation and do not estimate peak memory or UI responsiveness.

| Synthetic input | UTF-8 bytes | UTF-16 code units | Status and scanned units | Median / p95 | p95 heap / RSS delta |
|---|---:|---:|---|---:|---:|
| Ordinary ASCII | 5,242,880 | 5,242,880 | Complete, 5,242,880 | 40.241 / 40.983 ms | 0.019 / 0.281 MiB |
| Ordinary mixed | 5,242,880 | 3,647,223 | Complete, 3,647,223 | 29.377 / 30.494 ms | 0.021 / 0.148 MiB |
| Finding-dense | 5,242,880 | 4,194,304 | Finding limit, 40,001 | 1.022 / 1.254 ms | 2.288 / 0.258 MiB |
| One code unit above limit | 5,242,881 | 5,242,881 | Input limit, 0 | 0.005 / 0.005 ms | 0.001 / 0 MiB |

The finding-dense test reached 10,000 stored findings and stopped before the next one. Oversized and finding-dense results cannot create a plan. File-byte fidelity, browser and Office behavior, HTML security, accessibility, full offline evidence, and release artifacts remain future gates.
