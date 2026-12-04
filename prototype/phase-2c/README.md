# Phase 2C reviewed clipboard transformations

Build with `node scripts/build-phase2c.mjs` using the verified Windows x64 toolchain. Open `dist/phase-2c/index.html` locally in the tested Chrome or Edge installation. Open the adjacent `native-fixture.html` in another local tab for synthetic round trips. The fixture replaces the system clipboard when its copy button is pressed.

1. Copy a synthetic fixture and paste once into the application intake. The plain and HTML flavors are taken from the same event. Input stays in memory, including original line endings and clipboard framing.
2. Select **Prose**, enter a visible original UTF-16 range and attest it. Scan, select an eligible individual finding, then apply the selection. A finding includes its original code point and half-open range.
3. Review the plain result and inert formatting preview. Use **Copy reviewed rich text** only after validation enables it. The original plain, reviewed plain and rich actions are separate. Rich-copy failure does not write another format.
4. Paste in the synthetic destination. The destination confirms receipt of both clipboard formats. Restore the original to begin a fresh inspection or reset to release in-app content. The OS retains its own clipboard data.

## Alignment and fidelity

Rich editing demands both well-formed flavors, no material admission loss and exact positional agreement. A fixed Chromium fragment framing record and an attribute-free empty head and body shell can be omitted for inspection. Explicit NBSP entity representations are equivalent to a literal NBSP in the canonical serialization. Other parser changes, wrappers, unsupported formatting and unrecognized source semantics can cause refusal. Original captured values are unchanged.

The projection preserves normal text spacing when exact, handles protected literal preformatted text, represents adjacent blocks and list items with line breaks, uses a tab between adjacent table cells and a newline between rows, and maps explicit breaks separately. Plain LF or CRLF can represent a generated newline. No automatic list marker text is synthesized. Unknown whitespace modes, collapsed or ambiguous boundary whitespace, and unsupported clipboard-specific list or table projection are inspection-only. Cross-node corrections and preformatted, code, link, note, provenance-marked, or other recognized protected ranges remain uneditable. A line containing recognizable protected plain syntax can be withheld conservatively.

Each reviewed correction uses the existing core plan. The played-back original maps and formatting are checked again after applying selected operations. Reparse and detached sanitization must agree before any rich result becomes copyable. The preview contains no live imported link destinations. Supported model fidelity is validated separately from byte-for-byte or application-specific clipboard fidelity. This proof covers synthetic Chrome and Edge destinations. Office round trips, managed-browser policies, and peak memory are later evidence.

Run `node scripts/test-phase2c-browser.mjs chrome` and `node scripts/test-phase2c-browser.mjs edge` using headed supported local browsers. Tests replace the OS clipboard with synthetic input. The suite distinguishes native clipboard operations, browser-emulated offline operation and simulated failures.
