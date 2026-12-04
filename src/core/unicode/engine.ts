import { catalogueVersion, entryFor, operation } from './catalogue.ts';
import type { Operation, RuleId } from './catalogue.ts';
import { makeContext, reviewStatus, validSpan } from './context.ts';
import type { Context, ReviewStatus, RevisionOptions } from './context.ts';

export const limits = Object.freeze({ inputCodeUnits: 5 * 1024 * 1024, findings: 10_000 });
const nonBreakingSpace = 0x00a0;
const ordinarySpace = 0x0020;
const replacementText = String.fromCharCode(ordinarySpace);

export type Revision = Readonly<{ text: string; context: Context }>;
export type Finding = Readonly<{
  id: string;
  ruleId: RuleId;
  kind: 'scalar' | 'isolated-code-unit';
  value: number;
  officialName: string | null;
  nameAlias: string | null;
  generalCategory: string;
  start: number;
  end: number;
  line: number;
  columnUtf16: number;
  review: ReviewStatus | 'report-only' | 'protected-rule';
  operation: Operation | null;
}>;

export type ScanResult = Readonly<{
  catalogueVersion: typeof catalogueVersion;
  status: 'complete' | 'input-limit' | 'finding-limit';
  inputCodeUnits: number;
  scannedCodeUnits: number;
  scalarCount: number;
  isolatedSurrogateCount: number;
  findings: readonly Finding[];
}>;

export type PlannedEdit = Readonly<{
  findingId: string;
  ruleId: RuleId;
  operation: Operation;
  start: number;
  end: number;
  expectedCodeUnit: number;
  replacementCodeUnit: number;
}>;

export type EditPlan = Readonly<{
  catalogueVersion: typeof catalogueVersion;
  profile: Context['profile'];
  edits: readonly PlannedEdit[];
}>;

type FailureReason = 'foreign-scan' | 'incomplete-scan' | 'invalid-selection' |
  'duplicate-selection' | 'unknown-finding' | 'ineligible-finding' |
  'foreign-plan' | 'stale-plan' | 'invalid-plan';
type Failure = Readonly<{ ok: false; reason: FailureReason }>;
type Success<T> = Readonly<{ ok: true; value: T }>;
type Result<T> = Success<T> | Failure;

// Identity binds a capability to a snapshot without IDs, timestamps, or serializing text.
const revisions = new WeakSet<Revision>();
const scans = new WeakMap<object, Revision>();
const plans = new WeakMap<object, Revision>();

function newRevision(text: string, context: Context): Revision {
  const revision = Object.freeze({ text, context });
  revisions.add(revision);
  return revision;
}

export function createRevision(text: string, options: RevisionOptions = {}): Revision {
  if (typeof text !== 'string') throw new TypeError('Revision text must be a string');
  return newRevision(text, makeContext(text, options));
}

function requireRevision(revision: Revision): void {
  if (!revisions.has(revision)) throw new TypeError('Unknown revision');
}

function makeFinding(
  revision: Revision, entry: NonNullable<ReturnType<typeof entryFor>>, value: number,
  start: number, end: number, line: number, lineStart: number,
): Finding {
  const { rule, officialName, nameAlias, generalCategory } = entry;
  let review: Finding['review'] = 'report-only';
  if (rule.policy === 'protect') review = 'protected-rule';
  if (rule.policy === 'review') review = reviewStatus(revision.text, revision.context, start, end);
  return Object.freeze({
    id: `${rule.id}@${start}`,
    ruleId: rule.id,
    kind: rule.context === 'isolated-code-unit' ? 'isolated-code-unit' : 'scalar',
    value,
    officialName,
    nameAlias,
    generalCategory,
    start,
    end,
    line,
    columnUtf16: start - lineStart + 1,
    review,
    operation: review === 'eligible' ? rule.operation : null,
  });
}

export function scan(revision: Revision): ScanResult {
  requireRevision(revision);
  const { text } = revision;
  const findings: Finding[] = [];
  let status: ScanResult['status'] = 'complete';
  let offset = 0;
  let line = 1;
  let lineStart = 0;
  let scalarCount = 0;
  let isolatedSurrogateCount = 0;

  if (text.length > limits.inputCodeUnits) {
    status = 'input-limit';
  } else {
    while (offset < text.length) {
      const value = text.codePointAt(offset)!;
      const end = offset + (value > 0xffff ? 2 : 1);
      const entry = entryFor(value);
      if (entry) {
        if (findings.length === limits.findings) {
          status = 'finding-limit';
          break;
        }
        findings.push(makeFinding(revision, entry, value, offset, end, line, lineStart));
      }
      if (value >= 0xd800 && value <= 0xdfff) isolatedSurrogateCount += 1;
      else scalarCount += 1;
      if (value === 0x0d || value === 0x0a) {
        if (value === 0x0d || text.charCodeAt(offset - 1) !== 0x0d) line += 1;
        lineStart = end;
      }
      offset = end;
    }
  }

  const result: ScanResult = Object.freeze({
    catalogueVersion,
    status,
    inputCodeUnits: text.length,
    scannedCodeUnits: offset,
    scalarCount,
    isolatedSurrogateCount,
    findings: Object.freeze(findings),
  });
  scans.set(result, revision);
  return result;
}

export function plan(revision: Revision, result: ScanResult, selectedIds: readonly string[]): Result<EditPlan> {
  requireRevision(revision);
  if (scans.get(result) !== revision) return { ok: false, reason: 'foreign-scan' };
  if (result.status !== 'complete') return { ok: false, reason: 'incomplete-scan' };
  if (!Array.isArray(selectedIds) || selectedIds.length > limits.findings) {
    return { ok: false, reason: 'invalid-selection' };
  }
  const byId = new Map(result.findings.map((finding) => [finding.id, finding]));
  const seen = new Set<string>();
  const edits: PlannedEdit[] = [];
  for (const id of selectedIds) {
    if (typeof id !== 'string') return { ok: false, reason: 'invalid-selection' };
    if (seen.has(id)) return { ok: false, reason: 'duplicate-selection' };
    const finding = byId.get(id);
    if (!finding) return { ok: false, reason: 'unknown-finding' };
    if (finding.operation !== operation) return { ok: false, reason: 'ineligible-finding' };
    seen.add(id);
    edits.push(Object.freeze({
      findingId: finding.id,
      ruleId: finding.ruleId,
      operation,
      start: finding.start,
      end: finding.end,
      expectedCodeUnit: nonBreakingSpace,
      replacementCodeUnit: ordinarySpace,
    }));
  }
  edits.sort((left, right) => left.start - right.start);
  const issued: EditPlan = Object.freeze({
    catalogueVersion,
    profile: revision.context.profile,
    edits: Object.freeze(edits),
  });
  plans.set(issued, revision);
  return { ok: true, value: issued };
}

export function validatePlan(revision: Revision, candidate: unknown): Result<EditPlan> {
  requireRevision(revision);
  if (typeof candidate !== 'object' || candidate === null) return { ok: false, reason: 'foreign-plan' };
  const source = plans.get(candidate);
  if (!source) return { ok: false, reason: 'foreign-plan' };
  if (source !== revision) return { ok: false, reason: 'stale-plan' };

  const issued = candidate as EditPlan;
  if (!approvedEditsAreValid(revision, issued)) return { ok: false, reason: 'invalid-plan' };
  return { ok: true, value: issued };
}

// Internal verification has no authority to mint plans or write text.
export function approvedEditsAreValid(revision: Revision, candidate: EditPlan): boolean {
  if (candidate.catalogueVersion !== catalogueVersion || candidate.profile !== revision.context.profile) return false;
  let previousEnd = 0;
  for (const edit of candidate.edits) {
    const rule = entryFor(revision.text.charCodeAt(edit.start))?.rule;
    if (!validSpan(revision.text, edit.start, edit.end) || edit.start < previousEnd ||
        edit.end !== edit.start + 1 || !rule || rule.id !== edit.ruleId || rule.operation !== operation ||
        edit.findingId !== `${rule.id}@${edit.start}` ||
        edit.operation !== operation || edit.expectedCodeUnit !== nonBreakingSpace ||
        edit.replacementCodeUnit !== ordinarySpace ||
        reviewStatus(revision.text, revision.context, edit.start, edit.end) !== 'eligible') {
      return false;
    }
    previousEnd = edit.end;
  }
  return true;
}

export function apply(
  revision: Revision, candidate: unknown,
): Result<Readonly<{ revision: Revision; appliedCount: number; remaining: ScanResult }>> {
  const validated = validatePlan(revision, candidate);
  if (!validated.ok) return validated;
  const { edits } = validated.value;
  const parts: string[] = [];
  let offset = 0;
  for (const { start, end } of edits) {
    parts.push(revision.text.slice(offset, start), replacementText);
    offset = end;
  }
  parts.push(revision.text.slice(offset));
  // This operation preserves UTF-16 length, so trusted context offsets remain valid.
  const updated = newRevision(parts.join(''), revision.context);
  return { ok: true, value: Object.freeze({
    revision: updated,
    appliedCount: edits.length,
    remaining: scan(updated),
  }) };
}
