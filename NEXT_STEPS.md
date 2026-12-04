# Next steps

The owner accepted the Phase 2A standalone clipboard proof of concept with its documented Edge testing gaps and clipboard concurrency finding. The authorized baseline commit includes a 75-test regression baseline. Phase 2B may begin after the baseline commit passes verification.

## Phase 2B proposal

1. Verify the approved dependency graph and complete the local threat model. Carry forward the remaining Edge checks using the [manual and scripted test instructions](prototype/phase-2a/README.md) where local browser policy permits them. Resolve GM-R2A-001 before expanding clipboard functionality.
2. After approval, evaluate parse5 8.1.1 for a data-only first parse and DOMPurify 3.5.1 for secondary filtering. Define a typed style and URL allowlist and a separate export contract. Keep parsing limits and hostile fixtures in the gate. Show presentation and provenance losses explicitly.
3. Observe load attempts and blocked attempts before any preview mount. Evaluate esbuild 0.28.2 only if an approved single-file bundle needs the module graph. Evaluate Playwright Test 1.65.2 only if a confirmed test coverage gap warrants it. Installation, browser downloads and lifecycle scripts remain separately authorized.
4. Defer rich/plain alignment, text-node edits and native Office round trips to their later gates. Maintain the current single-file preference and reconsider a launcher only after reproducible browser evidence and separate approval.

Defer the full UI, accessibility, packaging, batch processing, and conditional single-DOCX work to their approved gates.
