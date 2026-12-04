# GlyphMendry

Inspect. Clean. Preserve.

GlyphMendry is an offline Unicode inspection and reviewed cleanup utility in development. Start with [Architecture](ARCHITECTURE.md) and the [Unicode catalogue](UNICODE_CATALOGUE.md). See the [Phase 2A proof of concept](prototype/phase-2a/README.md) for direct-file clipboard testing with synthetic data.

## Local development

Use Node.js 24 and npm 11. The dependency is a pinned TypeScript compiler, used only in development. Follow the applicable approval before installing from the official npm registry.

```text
npm ci --ignore-scripts --no-audit --no-fund --no-update-notifier
npm run unicode:verify
npm run typecheck
npm test
npm run test:coverage
npm run build
npm run benchmark
```

The engine defaults to inspection. The only eligible corrective operation is an individually selected no-break space to ordinary space replacement in explicitly attested prose. The versioned diagnostic catalogue describes characters and contexts. It provides no authorship or watermark verdicts.

Original GlyphMendry code is available under the [MIT license](LICENSE). The bundled Unicode source data and generated metadata have their own [notices](THIRD_PARTY_NOTICES.md). See [Next steps](NEXT_STEPS.md) for the current review gate.
