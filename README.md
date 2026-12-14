# GlyphMendry

Inspect. Clean. Preserve.

GlyphMendry is an offline clipboard workspace for Unicode inspection and reviewed cleanup. The standalone HTML was tested by opening it directly on Windows 11 in desktop Chrome and Edge. Extract the archive and open `index.html`. No server or developer toolchain is needed for the prebuilt application.

1. Paste plain or formatted text into **Paste text**. Inspection starts automatically. The original stays unchanged within the session.
2. For ordinary writing, choose **Clean text** to authorize supported no-break space replacements throughout the current paste. Processing uses bounded internal windows, including text outside the preview. For code or technical notation, copy unchanged text.
3. Choose **Copy cleaned text** or **Copy unchanged text** as offered. When formatted output is ready, **Copy as plain text** copies the current text without its formatting. If formatting cannot be verified, the app explicitly offers original plain text. A denied clipboard write can expose manual plain-text selection.

The one supported correction replaces U+00A0 with U+0020 between ASCII letters in eligible context. Protected spans, structural separators and unsupported cases remain unchanged or are refused. A capped or incomplete inspection cannot authorize cleanup. **Visualize characters** labels catalogue spaces, script fillers, tabs, line endings and invisible controls in the bounded plain preview. Markers may follow an intact sequence to preserve its display. U+FEFF in pasted text is labelled ZERO WIDTH NO-BREAK SPACE. **Show changes** highlights applied replacements at the same locations in Original text and Output text. The display markers stay out of the dedicated copy actions. **View detected characters** lists inspection findings separately. **Restore original** discards the cleaned result, and **Clear all** removes workspace state.

## Clipboard and privacy

Supported **text/plain** and **text/html** can be copied together after exact input alignment, independent reparse and model verification. Unsupported markup, metadata, unknown relationships and conflicting clipboard flavors can prevent formatted output. The evidenced flat heading, paragraph and hyphen-list layout admits separate exact LF and CRLF variants. Windows clipboard transfer can convert LF into CRLF. A matching supported CRLF pair can be repasted while preserving validated formatting.

The application holds pasted text and theme choice within the current tab and makes no runtime network requests. Theme choice resets on reload. Operating-system clipboard history, clipboard sync, browser extensions, process memory and destination behavior are outside the app. Clearing the workspace does not clear clipboard history or cancel a write already issued to the system.

GlyphMendry handles clipboard text. Document uploads, file imports, document modification, batch processing and DOCX processing are outside scope. Zero targeted findings does not certify authorship or absence of watermarks. Tested browser and destination fixtures do not establish universal formatting, Office or accessibility compatibility.

## Build from source on Windows x64

The complete source build uses a pinned Windows x64 esbuild binary. The verified reference toolchain is official Node.js 24.24.0 for Windows x64, its bundled npm 11.21.3 and TypeScript 6.0.3. Use a supported fixed Node 24.x release at or above 24.24.0, and repeat reproducibility and security checks before using a different toolchain for release. Verify the vendor's signed checksums and the archive and executable digests before running Node. The reference workflow runs npm offline against an already verified dependency tree, with lifecycle scripts disabled and optional Trusted Types declarations omitted. npm 11.21.3 bundles components with published advisories, so the validated workflow excludes package installation and archive extraction through npm. [Node release](https://nodejs.org/en/blog/release/v24.24.0) · [Node release signing keys](https://github.com/nodejs/release-keys) · [Example npm-bundled node-tar advisory](https://github.com/advisories/GHSA-wpwg-r92p-fjjh)

Run these commands with the verified toolchain and dependency tree. Check the process-local Node path and npm version first.

```text
node -p process.execPath
npm --version
npm run unicode:verify
npm run typecheck
npm test
npm run test:coverage
npm run build
node scripts/build-phase2a.mjs
node scripts/build-phase2b.mjs
node scripts/build-phase2c.mjs
node scripts/build-app.mjs
node --test tests/prototype/*.test.mjs
node --test tests/app/*.test.mjs
```

`dist/app/index.html` is the current standalone target. The earlier prototypes are internal regression evidence. Other source-build operating systems and architectures are deferred. Test fixtures and proof-of-concept artifacts stay out of the standalone distribution.

See the [Unicode catalogue](UNICODE_CATALOGUE.md), [third-party notices](THIRD_PARTY_NOTICES.md), [MIT license](LICENSE), [security policy](SECURITY.md) and [roadmap](NEXT_STEPS.md).
