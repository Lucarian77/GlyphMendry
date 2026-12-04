# Next steps

The owner accepted the independent Phase 1 review and approved the initial local baseline commit. Phase 2A is authorized after that baseline passes verification. Later implementation, commits, and publication require separate approval.

## Approved Phase 2A evidence

1. Build a minimal single-file clipboard proof of concept after approval. Launch it directly on Windows with current Edge and Chrome. Record permission, activation, focus, available MIME types, write errors, and explicit fallbacks. No loopback fallback unless direct-file restrictions are reproduced and the fallback is authorized.
2. Use synthetic rich-text specimens and compare native source-to-destination paste with local app-mediated paste in the named Word, Outlook, and OneNote variants. Confirm Office access before promising support. Keep runtime test traffic local.
3. Test a data-only parse and allowlist before any DOM mount. Measure resource attempts, navigation, sanitizer loss, provenance handling, then compare approved Unicode changes separately.

Defer the full UI, accessibility, packaging, batch processing, and conditional single-DOCX work to their approved gates.
