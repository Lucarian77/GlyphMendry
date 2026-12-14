# Security baseline

Phase 4A and R1 are accepted. GM-R4A-001 closes within the tested scope for exact visible range proposals and separate trusted confirmation in both paths. GM-R4A-002 through GM-R4A-010 are accepted within their implementation and planning boundaries. R1 preserves the first 4,096-unit authorization boundary, protected contexts, exact rich validation, and one pending clipboard write across session changes. GM-R3-001 spoken validation and GM-R3-016 rich fixture coverage remain limited. GM-R2B-002 build portability and GM-R2B-006 bundled-helper notice completeness are release work. The historical December 3 dependency audit describes its original snapshot.

## Current standalone scope

The current professional workflow authorizes cleanup through one deliberate, revision-bound **Clean text** action. Bounded internal windows and complete scans govern eligibility. The app only reads MIME data from the trusted paste event. Rich copy requires current, independently validated plain and HTML representations. Inert previews and diagnostics are separate from clipboard output. The application uses no runtime network access or persistent storage.

A pending clipboard write stays locked until settlement. Clear or restore revokes stale application state. The browser and OS govern any issued write, LF/CRLF transport, clipboard history and sync. The tested standalone runs directly in Chrome and Edge on Windows 11. The [security policy](SECURITY.md) describes private reporting and best-effort support after publication.

The following sections retain historical phase-specific controls and results. Earlier mentions of visible range attestation, standalone notice gaps or initial Edge restrictions describe those phases.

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

## Accepted Phase 3 baseline

The professional workspace reuses the reviewed HTML policies, response validator, detached preview, revision alignment, review plan, transformation and worker client. Its standalone page has a hash-scoped script and stylesheet and the same Trusted Types policy for a single-use owned Blob URL. Rich previews omit active destinations. Copy is from the currently validated result, with distinct plain and paired rich clipboard actions. A pending native write holds the application-wide lock until settling, including across reset and restore.

Search and pagination only affect presentation. The application creates at most 50 finding rows and uses the active scan, revision and row identity to interpret trusted selection events. Hidden selections remain subject to the same plan verification. The readable and diagnostic excerpts use text nodes, original UTF-16 coordinates and scalar-safe bounds. Exact applied edits are reported separately from admission diagnostics.

Appearance is an in-memory enum. The application does not call storage or read the clipboard outside the trusted paste event. File drops are canceled and file-only paste types are refused. Preview content, findings and status remain local. The new controller has one manual-selection cleanup path. Reset, replacement, restore and selection changes revoke the applicable reviewed state and clear manual text. An OS write already issued remains outside application cancellation.

The owner accepted closure of GM-R2C-001 for the professional controller, GM-R2E-001 for measured dense findings and GM-R2E-002 within the measured retention scope. The memory observations describe sampled heaps, references and browser processes. True peak memory and native clipboard write races remain unverified. The first Chrome fixture race and Edge focus timeout are retained as harness reliability observations. The December 3 dependency audit is historical evidence.

The remaining Phase 4 planning observations are GM-R3-001 for repeated finding identification, GM-R3-002 for long-text navigation, GM-R3-003 for prose attestation and GM-R3-004 for guidance and branding. Planning retains explicit trusted gestures, current revision identity and protected spans, the present limits, safe previews, offline direct-file packaging and session-only state. Spoken screen-reader checks, wider managed/browser configurations and 88 native Office clipboard cases remain pending. Build portability and bundled-helper notice completeness remain release gates.

## Phase 4A closeout controls

The local professional projection accepts only the exact LF and CRLF variants for the evidenced H3, paragraph and flat hyphen-list structure. Generated prefixes and separators remain protected with no HTML text-node path. The approved worker policy, detached DOMPurify, source equivalence and validation of the currently authorized cleanup remain in force. Unknown metadata and comments still withhold rich copy. The exact Google AI sample still has 166 attribute and 18 comment diagnostics, zero CSS diagnostics, an unpreserved relationship and exact flavor mismatch. The known earlier process-only PowerShell policy override was a testing procedure deviation. Current testing permits no such override. Edge loopback debugging is restricted to an owned disposable test browser on 127.0.0.1, with listener ownership verification and teardown. The December 3 advisory check remains historical. Helper licensing and build portability remain release gates.
