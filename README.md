# GlyphMendry

Inspect. Clean. Preserve.

GlyphMendry is an offline browser application for Unicode inspection and reviewed cleanup of plain and rich text pasted from the clipboard. Release 1.0 uses explicit paste and copy actions. The clipboard-only scope excludes document uploads, file import, direct file modification, batch processing and DOCX processing. See the [Phase 2C clipboard prototype](prototype/phase-2c/README.md).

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
node --test tests/prototype/*.test.mjs
npm run benchmark
```

The engine defaults to inspection. The only eligible corrective operation is an individually selected no-break space to ordinary space replacement in explicitly attested prose. The versioned diagnostic catalogue describes characters and contexts. It provides no authorship or watermark verdicts.

Original GlyphMendry code is available under the [MIT license](LICENSE). The bundled Unicode source data and generated metadata have their own [notices](THIRD_PARTY_NOTICES.md). See [Next steps](NEXT_STEPS.md) for the current review gate.
