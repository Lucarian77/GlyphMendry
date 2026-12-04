export type Span = Readonly<{ start: number; end: number }>;
export const profiles = Object.freeze(['inspect-only', 'prose', 'source-code', 'markdown'] as const);
export type Profile = (typeof profiles)[number];
const protectionKinds = ['code', 'markdown', 'url', 'citation', 'identifier', 'math',
  'typography', 'shaping', 'bidi', 'other'] as const;
export type ProtectionKind = (typeof protectionKinds)[number];
export type ProtectedSpan = Readonly<Span & { kind: ProtectionKind }>;
export type RevisionOptions = Readonly<{
  profile?: Profile;
  eligibleProse?: readonly Span[];
  protectedSpans?: readonly ProtectedSpan[];
}>;
export type Context = Readonly<{
  profile: Profile;
  eligibleProse: readonly Span[];
  protectedSpans: readonly ProtectedSpan[];
}>;
export type ReviewStatus = 'profile' | 'outside-attested-prose' | 'protected-context' | 'adjacency' | 'eligible';

export const maxContextSpans = 10_000;

function isScalarBoundary(text: string, offset: number): boolean {
  const before = text.charCodeAt(offset - 1);
  const at = text.charCodeAt(offset);
  return !(before >= 0xd800 && before <= 0xdbff && at >= 0xdc00 && at <= 0xdfff);
}

export function validSpan(text: string, start: number, end: number): boolean {
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) &&
    start >= 0 && end > start && end <= text.length &&
    isScalarBoundary(text, start) && isScalarBoundary(text, end);
}

function normalizeSpans<T extends Span>(text: string, spans: readonly T[], copy: (span: T) => T): readonly T[] {
  const ordered: T[] = [];
  for (const span of spans) {
    if (!span) throw new RangeError('Invalid context span');
    const normalized = copy(span);
    if (!validSpan(text, normalized.start, normalized.end)) throw new RangeError('Invalid context span');
    ordered.push(Object.freeze(normalized));
  }
  ordered.sort((left, right) => left.start - right.start);
  let previousEnd = 0;
  for (const span of ordered) {
    if (span.start < previousEnd) throw new RangeError('Overlapping context spans');
    previousEnd = span.end;
  }
  return Object.freeze(ordered);
}

export function makeContext(text: string, options: RevisionOptions): Context {
  const { profile = 'inspect-only', eligibleProse = [], protectedSpans = [] } = options;
  if (!profiles.includes(profile)) throw new TypeError('Unknown inspection profile');
  if (!Array.isArray(eligibleProse) || !Array.isArray(protectedSpans)) throw new TypeError('Invalid context lists');
  if (eligibleProse.length + protectedSpans.length > maxContextSpans) throw new RangeError('Context span limit exceeded');
  return Object.freeze({
    profile,
    eligibleProse: normalizeSpans(text, eligibleProse, ({ start, end }) => ({ start, end })),
    protectedSpans: normalizeSpans(text, protectedSpans, ({ start, end, kind }) => {
      if (!protectionKinds.includes(kind)) throw new TypeError('Unknown protection kind');
      return { start, end, kind };
    }),
  });
}

function firstEndingAfter(spans: readonly Span[], point: number): Span | undefined {
  let low = 0;
  let high = spans.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (spans[middle]!.end <= point) low = middle + 1;
    else high = middle;
  }
  return spans[low];
}

function isAsciiLetter(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

export function reviewStatus(text: string, context: Context, start: number, end: number): ReviewStatus {
  if (context.profile !== 'prose') return 'profile';
  const left = start - 1;
  const right = end + 1;
  const protectedSpan = firstEndingAfter(context.protectedSpans, left);
  if (protectedSpan && protectedSpan.start < right) return 'protected-context';
  const eligibleSpan = firstEndingAfter(context.eligibleProse, left);
  if (!eligibleSpan || eligibleSpan.start > left || eligibleSpan.end < right) return 'outside-attested-prose';
  if (!isAsciiLetter(text.charCodeAt(left)) || !isAsciiLetter(text.charCodeAt(end))) return 'adjacency';
  return 'eligible';
}
