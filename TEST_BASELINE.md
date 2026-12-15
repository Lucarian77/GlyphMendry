# Test baselines

## Current professional application

The accepted integrated baseline is 246 automated tests, 250 functional and security browser scenarios, 22 accessibility checks and 16 separately tracked focused checks. The 250 scenarios split into 156 current-application checks and 94 retained historical scenarios on identical artifacts. Version 1.0.0 requires fresh execution of the 156 current checks, 22 accessibility checks and 16 focused checks. Two isolated builds must produce 19 outputs, with 17 historical outputs, the notices, scripts, styles and both worker identities unchanged. Use the [restricted Windows x64 reference procedure](CONTRIBUTING.md#restricted-windows-x64-reference-build).

Verify direct-file behavior in Chrome and Edge, including native LF/CRLF transport and repaste, literal U+2022, actual clipboard denial, protected content, offline behavior and resource lifecycle. Copy and repaste results are distinct from internal exact-text assertions. Spoken screen-reader output, 88 Microsoft Office cases, Firefox, simultaneous native clipboard contention, broader managed-browser environments and absolute memory peaks remain separate evidence. GM-R3COMP-001 remains open within bounded performance investigation.

## Historical Phase 1 test baseline

Commands below describe the original validation records. They are historical evidence. Current builds require the verified pre-existing tree and the restricted procedure above.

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

## Phase 2A direct-file clipboard checks

The core suite still passes all 72 tests with the established coverage. Build the proof with `node scripts/build-phase2a.mjs` and verify its packaged layout and CSP hashes with `node --test tests/prototype/phase2a-package.test.mjs`.

| Check | Chrome | Edge |
|---|---|---|
| Direct `file:` launch and secure context | Verified in the installed headed browser with an isolated profile | Verified in a dedicated native window |
| Native selection baseline and fixed rich ClipboardItem round trip | Verified using browser key input and trusted paste events | Verified using native Windows copy and paste gestures |
| Plain copy, repeat paste and reset | Verified, including OS clipboard survival | Verified with native actions and plain-only paste after reset |
| Permission and API paths | Background and focused denials verified. Missing API, MIME and pending-write cases exercised with test doubles | Available APIs succeeded. Denial, missing API and MIME edge cases remain pending |
| Isolated offline launch and requests | Verified through DevTools emulation and per-page event observation. Hostile scripted paste stayed inert with zero blocked or external requests | Verified through the Network panel's Offline mode. It showed only the local document during the fixed-specimen test. Scripted hostile-input and malformed/empty flavors are pending |

The synthetic clipboard API destination received 94 plain and 484 HTML UTF-16 units in both browsers. Their native selections produced 92 plain and 2,127 HTML units. The native copy used a different list-to-text representation and included extra computed styles. The test validates representative structure and two font sizes. It does not validate Office interoperability or arbitrary rich clipboard fidelity.

The accepted Phase 2A regression baseline is 72 core tests plus three package tests. The Chrome scripted evidence and native Edge observations are separate. The Edge scripted negative matrix remains pending. GM-R2A-001 is a simulated pending-write/manual-copy finding. Native timing has yet to be verified.

## Phase 2B baseline and additional evidence

The 72 core and three existing package tests passed, with 100% lines, 98.76% branches and 100% functions on the tracked core set. The 10 core outputs matched Phase 1 byte-for-byte. The dependency boundary assertion now checks the exact reviewed graph, including hashes and roles.

An additional 16 policy and two package tests passed. Chrome passed 11 packaged Phase 2B checks and 11 Phase 2A browser regression checks. A fresh offline tab with cache disabled watched the document and its authored Blob workers. Four intended Trusted Types denials occurred separately in the isolated negative test. Edge's scripted launcher exited before a connection. Native Edge passed direct-file, fixed formatting, both flavor actions, reset, and offline admission. The offline Network panel showed the local HTML and one authored Blob worker. Edge scripted negatives remain pending.

The Chrome check for an exact 2 MiB synthetic comment and one visible character took about 82 ms end-to-end in this harness. The sample includes synthetic clipboard dispatch and the worker round trip. It makes no Office performance claim.

## Accepted Phase 2B-R1 baseline

The owner approved installed npm 11.21.3 with Node 24.22.3 and TypeScript 6.0.3 and retained that toolchain for Phase 2C. The packageManager field continues to record npm 11.19.1. Execute the installed npm CLI through the approved Node executable and resolve validation subprocesses to the same Node. The original 93 scenarios passed before remediation and all 14 original build outputs reproduced byte-for-byte with that toolchain. The dependency graph, lockfile and compiler configuration were preserved.

R1 adds 53 Node provenance and response scenarios in `tests/prototype/phase2b-r1.test.mjs`. These cover supported and lost provenance, credible parser responses, exact envelopes and diagnostics, node and text limits, duplicate and cyclic data, canonical policy values, and export consistency. The historical Phase 2B secondary rejection scenario now forces a secondary comparison difference after a valid native worker response. The new suite covers earlier rejection of out-of-policy worker data.

The separate R1 browser harness tests the packaged standalone artifact and distinguishes real workers from simulated failures. It records worker byte hashes, Blob allocations and releases, termination and handler release, no unexpected resource attempts across ordinary and offline runs, and a separate worker CSP negative control. These counts measure observed lifecycle events. Native clipboard timing and memory are outside those measurements. The independent review package contains the complete Chrome and Edge commands, logs, manifests and browser limitations.

The accepted baseline is 146 automated tests and 32 scripted checks per primary browser. Independent review ran 77 direct tests and 69 adapted worker-based tests. The standalone Windows builds, native clipboard operations and browser harness runs are Codex evidence. Historical Edge startup failures remain documented alongside the successful matrices on the tested installation.

## Accepted Phase 2C baseline

Phase 2C adds 25 automated alignment, review, transform and packaging cases for 171 total. Chrome and Edge each passed 47 scripted scenarios, including three Phase 2C native rich clipboard round trips per browser. Two local clean Windows builds agreed on 17 outputs and retained earlier output bytes. Core coverage remains 100% lines, 98.76% branches and 100% functions for the three measured behavioral modules.

The independent reviewer verified source and applicable tests in Linux. Native Windows browser validation, exact Windows rebuilds and resource observations are Codex evidence. Node 24.22.3, npm 11.21.3 under the approved exception and TypeScript 6.0.3 remain required. The reviewed manifest retains npm 11.19.1 in the packageManager field. Office-origin alignment and real Office destinations require separate evidence. No native OS race or peak-memory measurement is part of this baseline.

## Conditional Phase 2D acceptance

The independent review accepted the 171 automated tests, 94 browser scenarios and 17 reproducible outputs. The four native browser controls and 17 direct synthetic probes are accepted within their measured scopes. All 88 native Office cases remain pending. Phase 2E adds clipboard capacity, performance, memory and lifecycle evidence and investigates the intermittent test-only DevTools probe associated with GM-R2D-001.

## Accepted Phase 2E baseline

Accepted evidence includes 940 lifecycle cycles and 144 native clipboard workflows across the installed Chrome and Edge builds. The 171 automated, 94 historical browser and 17 historical output baselines carry forward. The real-worker CSP control passed ten dedicated profiles in each browser, and both deliberate false assertions failed. Memory and reliability closures apply to the measured installations and workloads. Phase 3 retains the prototype artifacts and separately measures dense findings and post-reset retention in the professional application.

## Accepted Phase 3 baseline

Build the separate professional target with `node scripts/build-app.mjs`. Run the 11 additional presentation, theme and package tests with `node --test tests/app/*.test.mjs`. Run `node scripts/test-app-browser.mjs chrome` and then `node scripts/test-app-browser.mjs edge` against the packaged workspace and the historical synthetic clipboard fixture. These are separate from the 171 historical automated tests and 94 historical browser checks. Two clean builds verify the 17 historical output bytes and the new HTML and notices. At that milestone, the professional package contained the HTML and notices. Version 1.0.0 uses the four-file distribution described in the README.

The accepted Phase 4A-R1 baseline is 188 automated tests, 158 browser functional and security checks, 18 separate browser accessibility checks and 19 byte-reproducible outputs, including 17 unchanged historical outputs. The 188 tests comprise 72 core, 99 historical prototype and 17 professional cases. Measured core coverage remains 100% lines, 98.76% branches and 100% functions. The professional accessibility checks include native zoom through 200%, 320 CSS pixel reflow, contrast, keyboard workflow and accessibility-tree observations on the installed Chrome and Edge.

The owner's screenshots corroborate the displayed two-change and 240-change workflows. Exact native clipboard output is separate closeout evidence. The owner's copy, clear and repaste check, all 88 native Office interoperability cases, spoken screen-reader checks, native OS clipboard race timing, wider managed-browser coverage and true peak memory remain outstanding. Phase 2D acceptance is conditional on the measured browser and synthetic scope. The earlier investigation found four supported rich round trips in 15 synthetic captures per browser. GM-R3-016 remains limited to those fixtures.

The R2-UX closeout retains 206 automated cases and adds the exact UTF-8 packaged title assertion for GM-R2UX-001. It retains 144 functional and security checks, 20 accessibility checks and 19 reproducible outputs, including the 17 unchanged historical outputs. Native Chrome and Edge verify the exact 86-, 972- and 4,762-unit expected output and offline formatted output. Owner screenshots establish the displayed inspection and formatting status. The owner’s final cleanup and clipboard result remains pending.

Dense testing uses the original 9,000, 10,000 and 10,001 synthetic finding workloads. The workspace mounts up to 50 findings at a time. The 10,001 case exposes the capped list of 10,000 findings with explicit partial-scan status and no reviewed output. Chrome and Edge sample scan dispatch, paging and filtering separately from pure processing and native clipboard round trips.

There is a separate 100-cycle diagnostic cohort per browser with weak references to prior preview nodes, finding rows and result nodes. It records pre-reset, post-reset, extended idle and diagnostic GC checkpoints, with GC used only in that last checkpoint. Non-diagnostic cohorts track observed worker and Blob URL ownership across acceptance, refusal, reset, restore, replacement and simulated pending writes and cancellation. Results describe the installed browsers and synthetic workloads. Office and native OS race timing have separate evidence requirements.

GM-R2E-001 and GM-R2E-002 are closed within their measured scopes. The primary Edge diagnostic's elevated aggregate browser working set did not recur at that level in the repeat. Both reports remain available. The first Chrome synthetic fixture race and Edge focus timeout remain documented with their successful reruns. All 88 native Office cases remain outstanding.

## Phase 4A final closeout verification

Closeout retains all 235 R3-R3 automated cases, adds the exact CRLF counterpart assertions and preserves the 212 historical browser scenarios, both corrected literal bullet cases, 22 accessibility scenarios and the 17 historical build outputs. R3-R3 and final measured results are recorded separately from the owner visual tests. Exact internal output and actual native clipboard output are separate evidence. LF to CRLF transfer is measured at the Windows clipboard boundary, with exact supported CRLF repaste validated independently. The 88 Microsoft Office cases, spoken screen-reader testing, broader managed browser coverage, native OS race timing and absolute memory peaks remain outstanding. GM-R3COMP-001 remains open for measured hardening.
