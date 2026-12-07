# GlyphMendry

Inspect. Clean. Preserve.

GlyphMendry is an offline browser application for Unicode inspection and reviewed cleanup of plain and rich text pasted from the clipboard. Open the standalone `dist/app/index.html` directly in Chrome or Edge after building it.

1. Focus the paste target and paste plain or rich text. Inspection starts automatically. **Inspect text again** under Advanced settings rescans the capture.
2. Choose **Clean text**, review the exact original range, and confirm that it is ordinary prose. Choose **Apply changes** to approve all eligible corrections in that range. To choose individual corrections, open **Review individual findings** instead. Advanced settings offers profile selection, numeric range review and diagnostics.
3. Compare **Original text** with **Cleaned text** and use **Copy cleaned text**. The copy controls identify cleaned or unchanged output and its format. Formatted output requires exact alignment and supported formatting. **Restore original** discards reviewed changes. **Clear session** removes the captured content from the workspace.

Appearance supports Light, Dark and System and resets on reload. GlyphMendry does not store text or preferences. The clipboard-only scope excludes document uploads, file import, direct file modification, batch processing and DOCX processing. The [Phase 2C prototype](prototype/phase-2c/README.md) remains available for historical testing.

## Local development

Use Node.js 24.22.3 and TypeScript 6.0.3. The approved local exception uses installed npm 11.21.3 through the exact Node executable. The reviewed manifest retains npm 11.19.1 as its packageManager field. The standalone builds use the existing verified Windows x64 dependency tree.

```text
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
node scripts/test-app-browser.mjs chrome
node scripts/test-app-browser.mjs edge
npm run benchmark
```

The engine defaults to inspection. The only eligible corrective operation is an individually selected no-break space to ordinary space replacement in explicitly attested prose. The versioned diagnostic catalogue describes characters and contexts. It provides no authorship or watermark verdicts.

Original GlyphMendry code is available under the [MIT license](LICENSE). The bundled Unicode source data and generated metadata have their own [notices](THIRD_PARTY_NOTICES.md). See [Next steps](NEXT_STEPS.md) for the current review gate.
