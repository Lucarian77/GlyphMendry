# Security baseline

## Phase 1 boundaries

- Text is untrusted data. The core accepts strings, numeric spans, and finding IDs. It treats isolated UTF-16 surrogates as data and preserves every unselected code unit.
- Callers establish semantic context. The core validates coordinates, bounds, profile, provenance of scans and plans, and operation eligibility. Trusted canonicalization copies options before use. App adapters must derive their own attestations from a trusted control or known parser boundary. Imported data must never assert its own authority.
- The rule set has one corrective operation. A selected U+00A0 becomes U+0020 after validation. Output controls, formatting, logging and serialization belong to future adapters. The core does not produce display snippets or access storage, network or the clipboard.
- An incomplete scan cannot authorize a plan. Late invalid selections reject the entire selection. Forged plans, stale revisions and invalid intervals fail before output. Limits apply to finding count, code units, and context ranges.
- Node and the compiler are local developer tools. The dependency archive was verified against npm registry SHA-512 metadata. Lockfile-only resolution was inspected before installation. Install scripts are disabled. The registry audit sends dependency inventory and tool ecosystem metadata. Source, approval documents, test strings and private inputs are excluded from those requests.

## Phase 2A clipboard boundary

The standalone prototype intercepts native paste in its designated control and keeps both text flavors in memory. It renders escaped diagnostics using text nodes. Pasted HTML never reaches a browser parser, a live markup or URL sink, or a rich clipboard write. Only the fixed authored specimen reaches the HTML write path. Copy operations require explicit gestures and report success after resolution. Reset releases application references and clears the controls. An already-started OS clipboard write cannot be cancelled by reset.

The generated prototype has hash-based script and stylesheet policies, deny-by-default resource policies, and no Trusted Types policy creation. It contains no runtime networking, storage, or automatic clipboard reads. Chrome's monitored online and emulated-offline tests observed zero external or blocked page requests and zero CSP events while processing synthetic hostile markup. Edge's emulated-offline Network view showed only the local document during the fixed-specimen test. The Edge hostile attempted-request and denial cases remain pending. Page observations exclude unrelated browser background traffic.

Independent review accepted those Edge coverage limits. Scripted hostile input, empty and malformed flavors, focused denial, missing API or MIME, and pending-write cases remain to be exercised in Edge if permitted. The direct-file approach remains the baseline.

**GM-R2A-001.** A simulated pending application write can compete with manual copy because the prototype can expose manual selection or hide the pending indication after reset while an OS write is still outstanding. Independent review reproduced the conflict with a test double. Native Windows timing was unverified. Phase 2B must keep pending status visible across reset, suppress application-provided selection and writes until settlement, and prevent stale completion from changing current document status.

## Later proof

Phase 2 must establish a data-only HTML parse before browser DOM exposure, a narrow sanitizer and CSS/URL policy, inert previews, and zero input-induced resource-load attempts. Test the packaged file and compare against native Office clipboard transfer. Disclose presentation losses and preserve known provenance or withhold rich output if preservation cannot be proved.

File-byte fidelity, accessibility, system clipboard policy, browser-wide offline behavior, DOCX, batch processing and release artifacts require their own gates. Security and dependency findings for Phase 1 do not certify these future features.
