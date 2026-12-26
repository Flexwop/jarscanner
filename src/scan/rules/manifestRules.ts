import { baseSeverity } from './classRules';
import type { RuleId } from './catalogue';
import type { Match } from './match';

const attributes: readonly { id: RuleId; names: readonly string[]; value?: RegExp }[] = [
  { id: 'MAN-001', names: ['Premain-Class', 'Agent-Class', 'Launcher-Agent-Class'] },
  { id: 'MAN-002', names: ['Add-Opens', 'Add-Exports', 'Enable-Native-Access'] },
  {
    id: 'MAN-003',
    names: ['Class-Path'],
    // relative ones are normal, WorldEdit uses `../`
    value: /(?:^|\s)(?:[a-z][a-z+.-]{0,20}:|[\\/])/i,
  },
  // NeRAT
  {
    id: 'MAN-004',
    names: ['Implementation-Title', 'Implementation-Vendor'],
    value: /^(?:Java\(TM\) Platform|Oracle Corporation|Microsoft Corporation)/i,
  },
];

export function matchManifest(path: string, manifest: ReadonlyMap<string, string>): Match[] {
  return attributes.flatMap(({ id, names, value: pattern }) =>
    names.flatMap((name): Match[] => {
      const value = manifest.get(name.toLowerCase());
      if (value === undefined || (pattern && !pattern.test(value))) return [];
      return [
        {
          ...{ id, severity: baseSeverity(id) },
          evidence: {
            ...{ path, kind: 'metadata', method: null, offset: null, hiding: null },
            found: `${name}: ${value.slice(0, 200)}`,
          },
        },
      ];
    }),
  );
}
