# Contributing

Start with the [prebuilt standalone](README.md#open-the-standalone-app) to reproduce user-facing issues. Include the app version, archive SHA-256, browser and operating system versions, and a minimal synthetic plain-text or HTML example. Keep real clipboard text, credentials, internal records and private logs out of contributions. Use the [security policy](SECURITY.md) for suspected vulnerabilities.

Keep runtime behavior local and clipboard-only. Preserve approved dependency pins, Unicode rules, protected content and formatting-validation boundaries. Use synthetic or licensed fixtures. Changes to the frozen 1.0.0 candidate require separate review.

## Restricted Windows x64 reference build

This maintainer procedure assumes an independently verified, already prepared dependency tree. General public dependency installation and source-build preparation remain unsupported while GM-R4DR1-001 is open. There is no supported npm install or archive-extraction step. npm's bundled tools have published advisories, and disabling lifecycle scripts alone does not address archive ingestion risks.

The reference uses the signed official Windows x64 Node.js 24.24.0 distribution, its bundled npm 11.21.3, TypeScript 6.0.3 and the pinned Windows x64 esbuild binary. Verify the vendor signature and archive and executable digests, the process-local Node and npm paths, lockfile integrity, and the exact installed tree before use. Run the verified npm CLI with offline mode enabled and lifecycle scripts disabled. The approved tree omits the optional Trusted Types declarations. Other build platforms remain outside scope. [Node release](https://nodejs.org/en/blog/release/v24.24.0) · [Node release signing keys](https://github.com/nodejs/release-keys)

In that prepared environment, the reference validation commands are:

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

`dist/app/index.html` is the standalone app. The other builds serve historical regression checks. Keep generated prototypes, dependencies and test artifacts out of the runtime ZIP. Commands in the [historical test records](TEST_BASELINE.md) describe their original environments and do not authorize dependency preparation today.
