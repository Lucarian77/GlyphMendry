export { catalogue, catalogueVersion, unicodeVersion } from './catalogue.ts';
export type { Operation, RuleId } from './catalogue.ts';
export { maxContextSpans, profiles } from './context.ts';
export type { Profile, ProtectedSpan, ProtectionKind, RevisionOptions, Span } from './context.ts';
export { apply, createRevision, limits, plan, scan, validatePlan } from './engine.ts';
export type { EditPlan, Finding, PlannedEdit, Revision, ScanResult } from './engine.ts';
