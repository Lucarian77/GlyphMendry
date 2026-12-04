# Phase 2B secure HTML proof of concept

Build with `node scripts/build-phase2b.mjs` on the verified Windows x64 toolchain. Open `dist/phase-2b/index.html` directly in the browser. Keep the bundled third-party notices with it and use synthetic fixtures.

| Boundary | Admitted or reported behavior |
|---|---|
| Text and formatting | Text, headings, paragraphs, breaks, emphasis, quotes, code, nested lists, and table components. Bounded list numbering, spans, scope, language, direction, and title. Unknown wrappers can be unwrapped. Active or foreign subtrees are discarded and reported. |
| Inline style | Typed font family, size, weight and style, foreground and background colors, text-decoration-line, text alignment, vertical alignment, and white-space. Stylesheets, resource-bearing values, escapes, variables, unknown functions, and other declarations are excluded. |
| Links | Preview strips destinations. The export diagnostic may preserve checked absolute HTTP(S) values. Relative, encoded, credentialed and ambiguous destinations are excluded. |
| Provenance | Known citation, disclosure, provenance and attribution fields and document-note roles are preserved where the policy can represent them. Case variants of author or source metadata, known note relationships and citations in discarded content can trigger withholding. Visible safe text remains inspectable. |
| Clipboard | One paste captures independent flavors. Separate actions copy well-formed captured plain text or the authored fixed specimen. Reset clears document state. Write and selection controls remain disabled until an outstanding OS write settles. |

The shared clipboard cap is 2,097,152 UTF-16 units. HTML is limited to 2 MiB of UTF-8 before parse. The parser allows 4,000 allocations, 48 tree levels, 24 attributes per element and 12,000 total, 2,048 units per attribute, 262,144 text units, 2,097,152 serialized units, 40,000 adapter operations, 64 errors, and a 2,000 ms worker deadline. Duplicate attributes are refused. No partial preview or export survives refusal. Long export diagnostics are labeled excerpts.

The main thread checks worker responses before constructing DOM. It uses the parser node count as an upper bound for model nodes, the same depth and text ceilings (including discarded subtree text), and the same attribute ceilings (a nonempty style list counts as one input attribute). Each of the ten supported style properties may appear once. An admitted URL may include the slash added by standard absolute URL canonicalization. Valid export diagnostics must match fresh serialization and fit within the original output cap. The worker separately checks reparse equivalence. The main thread accepts only the structured-clone response fields, approved status and reason values and bounded loss counts.

## Local checks

Run the synthetic Chrome matrix with `node scripts/test-phase2b-browser.mjs chrome`. For Edge, use `edge` only in a local setup where the owned DevTools pipe is available. The harness replaces the clipboard with synthetic content during testing.

Run the R1 policy cases with `node --test tests/prototype/phase2b-r1.test.mjs` and the additional packaged cases with `node scripts/test-phase2b-r1-browser.mjs chrome` or `node scripts/test-phase2b-r1-browser.mjs edge`.

For manual Edge verification, open the file directly, click **Copy synthetic rich specimen**, focus intake, and press Ctrl+V. Both formats and the heading, emphasis, list and table should appear. Plain copy and reset should leave the next paste plain-only. In that tab's Network panel, select Offline, reload the same file, and repeat. Look for the local document and authored Blob worker only. Restore normal throttling afterward. No system-wide disconnect is required.

Older Edge builds prevented the approved scripted launcher from connecting. The R1 evidence records results for the installed build. Clipboard race timing remains simulated.
