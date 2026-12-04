import { catalogueVersion, characterMetadata, ruleDefinitions, sourceUrls, unicodeVersion } from './generated.ts';

export { catalogueVersion, unicodeVersion };

export const operation = 'replace-nbsp-with-space';
export type Operation = typeof operation;
type Definition = (typeof ruleDefinitions)[number];
export type RuleId = Definition['id'];
type Rule = Readonly<{
  id: RuleId;
  ranges: readonly (readonly [number, number])[];
  classification: Definition['classification'];
  policy: Definition['policy'];
  operation: Operation | null;
  context: Definition['context'];
  rationale: string;
  sources: readonly string[];
}>;

export const catalogue: readonly Rule[] = Object.freeze(ruleDefinitions.map((definition) => Object.freeze({
  ...definition,
  ranges: Object.freeze(definition.ranges.map((range) => Object.freeze([range[0], range[1]] as const))),
  sources: Object.freeze([...sourceUrls]),
})));

type Entry = Readonly<{
  rule: Rule;
  officialName: string | null;
  generalCategory: string;
  nameAlias: string | null;
}>;

const metadata = new Map(characterMetadata.map(([code, name, category, alias]) => [code, { name, category, alias }]));
const entries = new Map<number, Entry>();
let surrogateEntry: Entry | undefined;
for (const rule of catalogue) {
  if (rule.context === 'isolated-code-unit') {
    surrogateEntry = Object.freeze({ rule, officialName: null, generalCategory: 'Cs', nameAlias: null });
    continue;
  }
  for (const [first, last] of rule.ranges) {
    for (let code = first; code <= last; code += 1) {
      const properties = metadata.get(code);
      if (!properties) throw new Error('Generated rule metadata is missing');
      entries.set(code, Object.freeze({
        rule,
        officialName: properties.name,
        generalCategory: properties.category,
        nameAlias: properties.alias,
      }));
    }
  }
}

export function entryFor(value: number): Entry | undefined {
  if (value >= 0xd800 && value <= 0xdfff) return surrogateEntry;
  return entries.get(value);
}
