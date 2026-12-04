# GlyphMendry contributor instructions

- Read the owner-approved phase instructions and the Phase 0 kickoff when available in the local workspace. Check [NEXT_STEPS.md](NEXT_STEPS.md) for the current gate.
- Keep work inside the authorized phase. The owner separately authorizes commits, changes of phase, remote actions, and publication.
- Keep the 1.0 product clipboard-only. Document uploads, file ingestion, batch processing and DOCX processing are outside the active roadmap.
- Keep the Unicode engine deterministic and independent of browser, filesystem, network, storage, and process APIs. Separate inspection from editing. Use pinned Unicode data and approved rules.
- Use original implementation and synthetic or licensed fixtures. Keep original input immutable and preserve formatting and provenance as required by the product baseline.
- Keep approval documents, local paths, internal evidence, private samples, and raw logs out of the public source and release artifacts. Use no cloud review or additional skill installation without approval.
- Run Unicode verification, strict type checking, the unit suite, and the build after engine changes. Record reproducible commands, actual evidence, limitations, and the diff for review.
