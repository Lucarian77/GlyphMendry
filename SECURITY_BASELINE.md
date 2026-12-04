# Security baseline

## Phase 1 boundaries

- Text is untrusted data. The core accepts strings, numeric spans, and finding IDs. It treats isolated UTF-16 surrogates as data and preserves every unselected code unit.
- Callers establish semantic context. The core validates coordinates, bounds, profile, provenance of scans and plans, and operation eligibility. Trusted canonicalization copies options before use. App adapters must derive their own attestations from a trusted control or known parser boundary. Imported data must never assert its own authority.
- The rule set has one corrective operation. A selected U+00A0 becomes U+0020 after validation. Output controls, formatting, logging and serialization belong to future adapters. The core does not produce display snippets or access storage, network or the clipboard.
- An incomplete scan cannot authorize a plan. Late invalid selections reject the entire selection. Forged plans, stale revisions and invalid intervals fail before output. Limits apply to finding count, code units, and context ranges.
- Node and the compiler are local developer tools. The dependency archive was verified against npm registry SHA-512 metadata. Lockfile-only resolution was inspected before installation. Install scripts are disabled. The registry audit sends dependency inventory and tool ecosystem metadata. Source, approval documents, test strings and private inputs are excluded from those requests.

## Later proof

Phase 2 must establish a data-only HTML parse before browser DOM exposure, a narrow sanitizer and CSS/URL policy, inert previews, and zero input-induced resource-load attempts. Test the packaged file and compare against native Office clipboard transfer. Disclose presentation losses and preserve known provenance or withhold rich output if preservation cannot be proved.

File-byte fidelity, accessibility, system clipboard policy, browser-wide offline behavior, DOCX, batch processing and release artifacts require their own gates. Security and dependency findings for Phase 1 do not certify these future features.
