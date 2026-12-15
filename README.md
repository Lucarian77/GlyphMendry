# GlyphMendry

*Pronounced: GLIF-men-dree*

**Inspect. Clean. Preserve.**

GlyphMendry is a free, open-source clipboard workspace for inspecting Unicode, cleaning up supported spacing, and preserving supported rich-text formatting. It runs offline in a browser tab. Version **1.0.0** is prepared for the planned `Lucarian77/GlyphMendry` repository. 

## Open the standalone app

1. When the release is published, download `GlyphMendry-v1.0.0.zip` from [GitHub Releases](https://github.com/Lucarian77/GlyphMendry/releases). Verify the ZIP's SHA-256 against the checksum published through the trusted release channel.
2. Extract all four files and open `index.html` directly in desktop Chrome or Edge on Windows 11. The prebuilt app needs no server, installation, account, Node.js or npm.
3. Paste plain or formatted text into **Paste text**. Inspection starts automatically. Choose **Clean text** to apply the supported spacing correction to eligible text. For unchanged output, go directly to the available copy action.
4. Choose **Copy cleaned text** or **Copy unchanged text**. When formatted copy is available, **Copy as plain text** gives you the text alone. If formatted output cannot be validated, the app presents an explicit plain-text fallback.

![GlyphMendry in light mode showing validated formatting in the original and output panels](docs/images/glyphmendry-light.png)

## Inspect and review

The pinned [Unicode catalogue](UNICODE_CATALOGUE.md) covers 503 scalar entries across 17 rules, plus the existing diagnostic. Detection and correction are separate. The only correction replaces eligible U+00A0 NO-BREAK SPACE with U+0020 SPACE between ASCII letters. Protected contexts, citations, meaningful Unicode sequences and unsupported characters remain unchanged. An incomplete or capped inspection cannot authorize cleanup. Use unchanged copy for code or technical notation.

- **Visualize characters** displays read-only markers for spaces, tabs, line endings and other catalogue characters in the bounded plain preview.
- **Show changes** highlights the exact applied replacements in the original and output. Preview markers and diagnostics stay out of clipboard output.
- **Restore original** discards the cleaned result. **Clear all** clears the workspace.

![GlyphMendry in dark mode highlighting original no-break spaces and their replacement spaces](docs/images/glyphmendry-dark.png)

## Clipboard, compatibility and privacy

Validated rich output carries both plain text and supported HTML. Unsupported formatting, metadata, or conflicting clipboard flavors can make rich output unavailable. Windows clipboard transport can convert LF to CRLF. The tested matching CRLF profiles preserve validated structure on repaste. A denied write can offer manual plain-text selection, which can also change line endings.

The tested runtime scope is Windows 11 x64 with desktop Chrome 159.0.8154.59 and Edge 159.0.4402.55 in direct-file use. LibreOffice Writer 26.8.3.1 handled the tested destination fixtures. GlyphMendry refused rich input recaptured from Writer in those tests. Specific ChatGPT clipboard representations were supported. Google AI and Chatbox AI content can require the plain-text fallback. Compatibility depends on the actual clipboard data. Microsoft Office, Firefox, non-Windows runtime and spoken screen-reader output remain unverified. Large or heavily styled input can briefly delay the interface, particularly on the first run.

Text, results and theme choice stay in the tab. The app uses no persistent content storage, telemetry or runtime network connection. Reload resets the theme choice. OS clipboard history and sync, browser extensions, an issued clipboard write and destination retention are outside GlyphMendry’s control. Clearing the workspace does not erase those copies.

GlyphMendry handles clipboard text. Document upload, file import, DOCX and batch processing are outside the supported workflow. Inspection reports describe the selected Unicode catalogue and cannot establish authorship or certify that text is free of watermarking.

## Source and license

The supported initial distribution is the prebuilt standalone ZIP. The Windows x64 source-build procedure is a [restricted maintainer reference](CONTRIBUTING.md#restricted-windows-x64-reference-build) that requires an already verified dependency tree. General public dependency preparation remains unsupported.

GlyphMendry is by Adrian Lucaci and licensed under [MIT](LICENSE). See the [third-party notices](THIRD_PARTY_NOTICES.md), [security policy](SECURITY.md) and [changelog](CHANGELOG.md).
