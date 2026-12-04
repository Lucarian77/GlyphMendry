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

## Phase 2B verified controls

The first parse runs in a bounded data-only worker. A private Trusted Types policy accepts only the build-generated Blob URL for the current creation, once. The packaged CSP enforces Trusted Types and denies remote scripts, connections and resources. DOMPurify receives detached admitted nodes with `IN_PLACE: true` and `TRUSTED_TYPES_POLICY: null`. Any change to the detached tree refuses preview and export. Browser behavior without Trusted Types is outside the confirmed matrix.

The model admits ten enumerated CSS properties. Explicit CSSOM property writes preserve typed values while the CSP forbids inline style attributes. Preview omits link and citation destinations. An export representation may preserve checked HTTP(S) destinations and is displayed as diagnostic text. Recognized provenance loss withholds the representation. Chrome page and worker observers recorded zero input-induced requests, including blocked attempts and attempted local-file loads. Edge passed native fixed-fixture and offline admission. Its scripted negative matrix remains pending.

GM-R2A-001 is covered by synthetic delayed writes in the packaged Chrome prototype. App writes and both manual selection controls stay disabled until settlement. Reset or replacement clears document references and keeps the pending indication visible. The application cannot cancel an OS write or control copying outside the app.

## Accepted Phase 2B-R1 controls

The worker response is validated as data before even a detached document is constructed. The receiver enforces exact response variants and allowed refusal codes, known bounded diagnostic fields, the original typed attribute and style policy, ordered node structure and canonical serialization. It clears derived state on invalid data or presentation failure, while the independent captured plain flavor remains available. The sanitizer still compares the independently constructed detached tree and the worker still reparses the export model.

Provenance recognition includes supported metadata fields and note roles, case-insensitive author or source metadata, recognized citation elements and comments, and removed identifiers or relationship fields in a recognized context. Recognition runs in excluded subtrees and template content. When information is lost, the export diagnostic is withheld and safe preview remains available. Other producer-specific metadata and relationships may be outside this recognition policy.

Scripted browser instrumentation checks authored Blob bytes, data-only messages, paired URL revocations, handler cleanup and worker termination across actual admission and refusal and simulated failure paths. A separate worker-local data-URL control verifies that inherited CSP denies connections. Lifecycle accounting leaves GC and peak memory unmeasured.

Independent review accepted GM-R2B-001, GM-R2B-004 and GM-R2B-005 within the tested worker, provenance and response contracts. GM-R2B-003 is closed for the tested Edge installation. GM-R2A-001 remains closed at the application-control level with native OS race timing unverified. GM-R2A-002 remains closed for the reviewed Trusted Types architecture.

## Later proof

Phase 2C independent review accepted the narrow source-equivalence and positional alignment contract and closed GM-R2B-008 within it. Imported clipboard HTML remains immutable as captured. Material parser or admission differences, conflicting plain text and unsupported semantics prevent rich editing. Application and destination clipboard fidelity outside the approved browser fixtures remains an Office interoperability measurement. Phase 2D keeps the security boundary unchanged and requires isolated synthetic sources and destinations, no sending or synchronization, and no access to existing Office content.

Phase 2D is conditionally accepted. Four native browser controls and 17 synthetic probes support the reviewed security boundary. All 88 planned native Office cases remain pending a safe isolated environment. GM-R2C-002 and GM-R2C-003 remain open for Office-specific evidence.

The release handles pasted text and explicit clipboard writes. Document ingestion, filesystem access for document processing and batch/DOCX processing are excluded. Phase 2E profiling and test reliability are accepted within the tested scope. The professional interface preserves the clipboard, worker and authorization boundaries. Browser clipboard retention, native OS race timing and other managed browser configurations require separate evidence.
