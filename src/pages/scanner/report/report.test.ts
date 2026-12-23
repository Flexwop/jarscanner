import { describe, expect, it } from 'vitest';
import type { Evidence, Finding } from '../../../scan/findings';
import type { ScanResult } from '../../../scan/messages';
import { isWorkerMessage } from '../../../scan/messages';
import { indicatorGroups } from '../../../scan/rules/catalogue';
import { jsonReport, markdownReport, reportName } from './report';

const place: Evidence = {
  ...{ path: 'com/example/A.class', kind: 'text', found: 'http://203.0.113.7/' },
  ...{ method: 'run()V', offset: 1204, hiding: null },
};
const finding = (changes: Partial<Finding> = {}): Finding => ({
  ...{ id: 'NET-006', severity: 'medium', count: 1, evidence: [place], ...changes },
});
const base: ScanResult = {
  findings: [finding()],
  hashes: { sha256: 'a'.repeat(64), sha1: 'b'.repeat(40), md5: 'c'.repeat(32) },
  descriptors: [
    {
      ...{ format: 'fabric', path: 'fabric.mod.json', error: null, shortened: false },
      mods: [
        {
          ...{ id: 'x', name: 'Example', version: '1.0', description: null, authors: [] },
          ...{ entrypoints: [], dependencies: [] },
        },
      ],
    },
  ],
  ...{ entries: 12, nestedArchives: 0, nestedEntries: 0, declaredArchives: 0 },
  ...{ classes: 3, previewClasses: 0 },
  versions: { oldest: { major: 65, minor: 0 }, newest: { major: 65, minor: 0 } },
  problems: [{ kind: 'malformed-class', count: 2, examples: [{ path: 'B.class' }] }],
};
const file = { name: 'mod.jar', size: 1234 };
const parse = (result: ScanResult, name = file.name) =>
  JSON.parse(jsonReport({ ...file, name }, result)) as Record<string, unknown>;

describe('the report as JSON', () => {
  it('has everything the worker found, so that it can be read back', () => {
    const { schema, counts, metadata, findings, problems, ...rest } = parse(base);
    expect(schema).toBe(1);
    expect(rest.file).toEqual({ ...file, ...base.hashes });
    const result = { ...(counts as object), descriptors: metadata, findings, problems };
    const again = { type: 'result', result: { ...result, hashes: base.hashes } };
    expect(isWorkerMessage(again)).toBe(true);
    expect(findings).toEqual([
      {
        ...finding(),
        title: 'Contains a fixed public IP address',
        about: 'https://scanner.flexwop.studio/rules/#NET-006',
      },
    ]);
  });

  it('tells "not checked" from "nothing found"', () => {
    expect(parse({ ...base, findings: null }).findings).toBeNull();
    expect(parse({ ...base, findings: [] }).findings).toEqual([]);
  });

  it('keeps odd characters, written as numbers', () => {
    const name = 'a\u202Egpj\u200b\u0085\u{e0001}.jar';
    const text = jsonReport({ ...file, name }, base);
    expect(text).not.toMatch(/[\u202e\u200b\u0085\u{e0001}]/u);
    expect(text).toContain('\\u202E');
    expect(parse(base, name).file).toMatchObject({ name });
  });
});

describe('the report as Markdown', () => {
  it('can be read', () => {
    expect(markdownReport(file, base)).toBe(`# Jar scanner report

**Indicators were found that can point to harmful code. Read the findings.** Part of the file was not read. The list of problems says which. This is a static check against a list of known patterns. It does not show that the file is fine: obfuscated, encrypted or downloaded code can hide anything from it.

- File: \`mod.jar\`, 1,234 bytes
- SHA-256: \`${'a'.repeat(64)}\`
- Type: Fabric mod
- Says it is: \`Example\` \`1.0\`
- Classes: 3, compiled for Java 21 (class file version 65)
- Made with https://scanner.flexwop.studio

## Findings

### Medium: Contains a fixed public IP address ([NET-006](https://scanner.flexwop.studio/rules/#NET-006))

- \`http://203.0.113.7/\` in \`com/example/A.class\`, method \`run()V\`, offset 1,204

## Problems reading the file

- CLASS-001: 2 class files could not be read.
`);
  });

  it('lets no text of the file out of its code span', () => {
    const attack = '`` ![x](https://evil.example/) @everyone\n# Heading\u202e <b>';
    const hostile = { ...place, found: attack, path: attack, method: '`', rule: 'NET-006' };
    const text = markdownReport(
      { ...file, name: attack },
      { ...base, findings: [finding({ evidence: [hostile] })] },
    );
    const outside = text.replace(/(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/g, '');
    expect(outside).not.toMatch(/evil|everyone|<b>|^# Heading/m);
    expect(text).not.toContain('\u202e');
  });

  it('shows a few places of each rule', () => {
    const evidence = Array.from({ length: 20 }, () => place);
    const text = markdownReport(file, {
      ...base,
      findings: [finding({ count: 300, evidence, unreached: true })],
    });
    expect(text.match(/^- `http/gm)).toHaveLength(5);
    expect(text).toContain('- and 295 more');
    expect(text).toContain('Nothing that a loader or server starts leads to this code.');
  });

  it.each<[string, Partial<ScanResult>]>([
    ['nothing', { findings: [], problems: [] }],
    ['not checked', { findings: null }],
    [
      'every rule',
      {
        findings: indicatorGroups.flatMap(({ indicators }) =>
          indicators.map(({ id, severity }) => finding({ id, severity })),
        ),
      },
    ],
  ])('never sounds like a clearance: %s', (_, changes) => {
    const result = { ...base, ...changes };
    for (const text of [markdownReport(file, result), jsonReport(file, result)]) {
      expect(text).not.toMatch(
        /\b(?:safe|safely|clean|secure|trusted|verified|malware|virus|antivirus|harmless)\b/i,
      );
      expect(text).toMatch(/does not show that|says nothing about/);
    }
  });
});

it('gives the saved file an ordinary name', () => {
  expect(reportName('My mod 1.0.jar', 'json')).toBe('My_mod_1.0-report.json');
  expect(reportName('../..\\a\u202E.jar', 'md')).toBe('_.._a_-report.md');
  expect(reportName('.jar', 'md')).toBe('file-report.md');
});
