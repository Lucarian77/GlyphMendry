# GlyphMendry

Inspect. Clean. Preserve.

GlyphMendry is an offline Unicode inspection and reviewed cleanup utility in development. Start with [Architecture](ARCHITECTURE.md) and the [Unicode catalogue](UNICODE_CATALOGUE.md). The [Phase 2A clipboard proof](prototype/phase-2a/README.md) and [Phase 2B HTML admission proof](prototype/phase-2b/README.md) use synthetic data.

## Local development

Use Node.js 24.22.3 and npm 11.19.1. The Phase 2B build uses the verified Windows x64 esbuild executable. Follow the applicable approval before installing pinned dependencies.

```text
npm ci --omit=optional --ignore-scripts --no-audit --no-fund --no-update-notifier
npm run unicode:verify
npm run typecheck
npm test
npm run test:coverage
npm run build
node scripts/build-phase2a.mjs
node scripts/build-phase2b.mjs
node --test tests/prototype/*.test.mjs
npm run benchmark
```

The engine defaults to inspection. The only eligible corrective operation is an individually selected no-break space to ordinary space replacement in explicitly attested prose. The versioned diagnostic catalogue describes characters and contexts. It provides no authorship or watermark verdicts.

Original GlyphMendry code is available under the [MIT license](LICENSE). The bundled Unicode source data and generated metadata have their own [notices](THIRD_PARTY_NOTICES.md). See [Next steps](NEXT_STEPS.md) for the current review gate.
