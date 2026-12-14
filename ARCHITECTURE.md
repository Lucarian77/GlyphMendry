# GlyphMendry architecture

Release 1.0 accepts document text through deliberate clipboard paste. The standalone HTML is opened locally to run the application. The rich pipeline consumes the clipboard HTML flavor with explicit review, preservation checks and separate copy controls. Office is evaluated only as a clipboard producer and destination.

## Current professional application

Trusted paste establishes an immutable session revision. A deliberate **Clean text** action authorizes the disclosed supported spacing cleanup throughout that revision. The adapter uses bounded internal windows, protects code and provenance contexts and requires a complete inspection. Exact rich alignment and independent verification apply to both unchanged and cleaned formatted output. Unsupported formatting exposes explicit plain fallback. Restore and clear invalidate derived state while native clipboard transport remains under browser and OS control.

The verified full source-build host is Windows x64. The browser runs the packaged self-contained HTML directly on the tested Windows 11 Chrome and Edge setups. See [README](README.md) for prerequisites and [notices](THIRD_PARTY_NOTICES.md) for emitted dependencies and helpers. The sections below describe the phase-specific architecture and historical prototypes.

## Phase 1 Unicode core

The entry point is [src/core/unicode/index.ts](src/core/unicode/index.ts). The core depends on ECMAScript and its own modules. Node type stripping runs the source in development, strict TypeScript performs type checking, and the local build emits ESM and declarations.

| API | Contract |
|---|---|
| `createRevision(text, options?)` | Creates an immutable source snapshot. The default profile is Inspect Only. The snapshot owns frozen, canonical copies of the validated context ranges. Invalid options or ranges throw without quoting source text. |
| `scan(revision)` | Returns a frozen result with status, counts, catalogue version, and findings in source order. Finding IDs combine rule ID and UTF-16 offset within that scan. |
| `plan(revision, scanResult, selectedIds)` | Accepts an authentic, complete scan for that exact revision. Rejects unknown, ineligible, or duplicate IDs. An empty selection produces a no-op plan. Accepted edits are ordered by position and derived from the catalogue. |
| `validatePlan(revision, candidate)` | Requires a plan issued by this engine instance for the exact revision. Rechecks the current catalogue version and profile, source code unit, finding ID, operation, valid intervals, ordering, and current protection policy. |
| `apply(revision, candidate)` | Validates the entire plan before copying any output. Returns a derived immutable revision, number of applied edits, and a new scan of the result. An invalid plan returns a reason and produces no revision. |

## Positions, counts and scope

- Offsets and ranges are UTF-16, zero-based and half-open. Finding line and UTF-16 column are one-based. CRLF counts as one line break. Lone CR and LF also start a line. The original line breaks are preserved. U+0085, U+2028 and U+2029 have catalogue entries without affecting this diagnostic line policy.
- Scalar counts include Unicode scalar values. A valid supplementary scalar occupies two code units. Isolated surrogates occupy one code unit and have their own count and finding kind. No grapheme counts are exposed.
- Inspect Only, Source Code, and Markdown are report-only. The Prose profile requires an explicit trusted caller attestation for each eligible interval. That interval must contain U+00A0 and both neighboring code units. Both neighbors must be ASCII letters. A protection span intersecting that three-unit window takes precedence. Protected spans carry a kind such as code, Markdown, URL, citation, identifier, math, typography, shaping, or bidi. The engine does no semantic guessing. Ordinary source may include unsafe-to-edit contexts even between two ASCII letters. An adapter that cannot establish eligibility must leave the range unattested.
- All context ranges must be nonempty, in-bounds, on scalar boundaries, and non-overlapping within each list. The two lists may overlap. The combined maximum is 10,000 ranges. Positions survive the sole supported edit because U+00A0 and U+0020 each occupy one code unit.
- Opaque scans and plans are in-memory capabilities. Internal weak associations bind them to an exact snapshot without hashing text or requiring randomness. Clones and serialized plans cannot authorize an edit. Identical text in a different revision is stale. A caller must validate against the current revision. An original immutable snapshot can still be independently reviewed. Releasing a session requires dropping its revisions, scans, and plans, since a retained capability keeps its snapshot reachable.
- An input above 5,242,880 code units yields `input-limit` with zero scanned units. If inspection encounters more than 10,000 findings, it returns `finding-limit`, the first 10,000 findings and the measured prefix counts. Exactly 10,000 is complete when the remaining input contains no additional finding. Incomplete scans cannot authorize plans. Scan time is linear in code units plus binary range lookups at candidate spaces. The synchronous core cannot interrupt an in-progress call. A future adapter can bound intake and schedule inspection off the UI thread.

See [UNICODE_CATALOGUE.md](UNICODE_CATALOGUE.md) for coverage and [SECURITY_BASELINE.md](SECURITY_BASELINE.md) for trust boundaries.

## Phase 2A direct-file proof of concept

The standalone prototype uses a separate build script and contains no Unicode engine integration. It captures two clipboard flavors from one paste event, with explicit absent and empty states. Captured content stays in memory. An upper bound limits retained input, and a shorter bound limits diagnostic display. Frozen captured strings are independent of escaped diagnostic labels. The prototype writes captured well-formed plain text on request and writes HTML only from the fixed authored specimen. It handles copy failure with an explicit selection fallback.

The browser creates the clipboard representation. The receiving browser may report HTML wrappers, added style declarations, different plain representations of lists, and Windows line endings. These are observations from the fixed synthetic comparison. They do not establish Office formatting fidelity. See [the prototype instructions](prototype/phase-2a/README.md) for reproduction.

## Phase 2B HTML admission

The [Phase 2B prototype](prototype/phase-2b/README.md) builds a standalone file with separate window and parser-worker bundles. One paste captures two independent MIME flavors under a shared UTF-16 cap. HTML passes a well-formedness and UTF-8 byte check before going to the worker. parse5 builds a data-only tree there. The worker projects it into admitted elements, attributes, text, and typed styles. It reparses serialization and withholds export when structure changes or recognized provenance cannot survive.

The browser validates both worker response variants, the entire restricted model and diagnostic fields before it constructs any DOM from a reply. It checks exported string content against fresh serialization. It then constructs nodes in a document without a browsing context, checks them with DOMPurify, and refuses on any change. The inert preview has no live link destinations. The receiver prepares the preview and diagnostic text before publishing them to the current session, and clears derived state if publication fails. The fixed specimen remains the only source of rich clipboard writes.

Reset and replacement dispose of the previous worker and clear raw and derived references. The app keeps outstanding clipboard writes visible and blocks its write and selection controls until settlement. A revision check prevents stale status. The Unicode engine remains separate.

## Phase 2C reviewed rich-text transformations

The separate [Phase 2C prototype](prototype/phase-2c/README.md) reuses the unchanged Phase 2B parser worker, serializer, response validator and detached sanitizer. A paste owns one immutable capture with fresh session identity. Rich editing requires source equivalence within the documented clipboard framing rules and an exact UTF-16 mapping from the plain flavor to model text or generated structural separators.

The user attests a visible plain interval, scans and individually selects findings. The public Unicode API issues and validates the plan. The browser binds the plan to the current revision and scan, maps the approved edits to a clone and compares the result with the core output. The restricted model must preserve all unrelated text, styles, attributes and structure through serialization, a fresh worker reparse and detached verification. Preview omits live destinations. The separate copy action writes both prepared formats together from the current result. Restore retains the exact captured originals and clears old authorizations.

## Phase 3 professional workspace

The accepted `app/` target builds to `dist/app/index.html` and adjacent notices. Its controller reuses the Phase 2B and 2C security, session and transformation modules. It retains the authored worker and uses a separate inline script and style policy for the professional package.

The professional workspace binds a disclosed whole-input cleanup action to an immutable original revision and complete inspection. It uses overlapping internal windows of at most 4,096 UTF-16 units and a maximum of 1,024 windows. Each correction still needs one window containing both neighbors. The whole-input adapter uses the core plan API and keeps the legacy visible-range authority separate. Protected spans, exact output, rich alignment and reparse are verified before copying. Findings are read-only with at most 50 rows per page. Appearance settings are session-only.

The professional rich-output adapter preserves the historical exact projection. It checks lexical CSS separator equivalence only inside matching typed style attributes. Unchanged formatted output has a separate revision-bound capability with no edit plan. Both rich output paths reparse a canonical serialization through the same worker, compare exact model and projection, then require detached verification before exposing copy.

The professional worker uses the versioned `glyphmendry-professional-css-r2` response. It retains exact typed values for the browser CSS extension, including the single approved inline span display priority. The professional preview verifies each added CSS declaration through CSSOM and detached DOMPurify. The original prototype worker and model are separate. Unsupported CSS, mismatched text flavors and ambiguous list projection withhold formatted copy.

The R2 professional worker recognizes the exact bounded margin and zero-width bottom border declarations and a level-four DIV heading with paired semantic attributes. A separate exact CRLF paragraph separator profile covers evidenced top-level native selection combinations. The same immutable profile applies to unchanged, cleaned and independently reparsed output.

The professional alignment path also recognizes an exact LF sequence for H3, P, P, a nonempty flat UL, and P. One generated ASCII hyphen and space per item and the double paragraph separator remain protected plain-only segments. Exact literal text and original HTML node paths stay authoritative for cleanup, independent reparse and clipboard export.

The generated-hyphen list profile has distinct LF and CRLF identities. Both consume the same admitted flat H3/P/P/UL/P tree, with protected structural offsets and exact literal text. Each profile preserves the received code units through transformation and independent reparse. Native clipboard conversion remains outside the stored revision. The Output text panel can show verified unchanged content before the user authorizes any corrections.
