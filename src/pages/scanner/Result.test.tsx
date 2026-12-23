import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider } from '../../router/RouterProvider';
import type { Evidence, Finding } from '../../scan/findings';
import type { ScanResult } from '../../scan/messages';
import type { DeclaredMod, Descriptor } from '../../scan/metadata/descriptor';
import { problemKinds, type Problem } from '../../scan/problems';
import { indicatorGroups } from '../../scan/rules/catalogue';
import type { Contents } from './contents/contentsClient';
import { Result } from './Result';

afterEach(cleanup);

const empty: ScanResult = {
  findings: [],
  hashes: { sha256: 'a'.repeat(64), sha1: 'b'.repeat(40), md5: 'c'.repeat(32) },
  descriptors: [],
  entries: 12,
  nestedArchives: 0,
  nestedEntries: 0,
  declaredArchives: 0,
  classes: 3,
  previewClasses: 0,
  versions: null,
  problems: [],
};
const mod: DeclaredMod = {
  id: 'example',
  name: 'Example',
  version: '1.0',
  description: 'First line\nsecond \u202Eline',
  authors: ['A', 'B'],
  entrypoints: [{ kind: 'main', target: 'com.example.Main' }],
  dependencies: [{ relation: 'depends', id: 'minecraft', versions: '26.1' }],
};
const fabric: Descriptor = {
  ...{ format: 'fabric', path: 'fabric.mod.json', mods: [mod] },
  ...{ error: null, shortened: false },
};
const forge: Descriptor = {
  ...{ format: 'forge', path: 'META-INF/mods.toml', shortened: true },
  mods: [{ ...mod, version: '1.1', entrypoints: [], authors: [] }],
  error: 'Line 3: a value was expected.',
};
const place: Evidence = {
  ...{ path: 'com/example/A.class', kind: 'text', found: 'http://203.0.113.7/' },
  ...{ method: 'run(Ljava/lang/String;[I)V', offset: 1204, hiding: null },
};
const finding = (severity: Finding['severity'], changes: Partial<Finding> = {}): Finding => ({
  ...{ id: 'NET-006', severity, count: 1, evidence: [place], ...changes },
});
const everyRule = indicatorGroups
  .flatMap(({ indicators }) => indicators)
  .map(({ id, severity }) => finding(severity, { id }));
const damaged: Problem = { kind: 'malformed-class', count: 1, examples: [{ path: 'B.class' }] };

const contents: Contents = { ask: () => Promise.resolve(null) };
const show = (changes: Partial<ScanResult> = {}, name = 'mod.jar') =>
  render(
    <Result
      file={new File(['x'], name)}
      result={{ ...empty, ...changes }}
      contents={contents}
      onAnother={onAnother}
    />,
    { wrapper: RouterProvider },
  ).container;
const onAnother = vi.fn();
const openTab = (name: 'Findings' | 'Details' | 'Contents') =>
  fireEvent.click(screen.getByRole('tab', { name: new RegExp(`^${name}`) }));
const panel = () => screen.getByRole('region', { name: /^Result for / });
const row = (name: string) =>
  within(panel()).getByRole('row', { name: new RegExp(`^${name}`) }).textContent;

const states: Record<string, Partial<ScanResult>> = {
  'not checked': { findings: null },
  'metadata of two loaders': { descriptors: [fabric, forge] },
  'unreadable metadata': { descriptors: [{ ...fabric, mods: [], error: 'It is damaged.' }] },
  'every problem': {
    problems: problemKinds.map((kind) => ({ kind, count: 30, examples: [{ path: 'x' }] })),
  },
  'not read at all': {
    findings: null,
    entries: 0,
    hashes: null,
    problems: [{ kind: 'file-too-large', count: 1, examples: [{ path: '' }] }],
  },
  'no match': {},
  'no match in the part that was read': { problems: [damaged] },
  'only low': { findings: [finding('low'), finding('info', { id: 'NET-001' })] },
  'every rule': { findings: everyRule },
  'every detail of a finding': {
    findings: [
      finding('medium', { id: 'CHAIN-002', link: 'calls', unreached: true }),
      finding('high', { id: 'CHAIN-005', link: 'place' }),
      finding('low', { id: 'OBF-003', evidence: [{ ...place, hiding: 'method', from: '"x"' }] }),
    ],
  },
  'a rule of a newer worker': { findings: [finding('high', { id: 'NEW-001' })] },
};

describe('Result', () => {
  // checks the rendered text, so new texts are covered too
  it.each(Object.entries(states))('never sounds like a clearance: %s', (_, changes) => {
    const drawn = show(changes);
    openTab('Details');
    const text = `${drawn.textContent} ${drawn.innerHTML}`;
    expect(text).not.toMatch(
      /\b(?:un)?safe(?:ly|ty)?\b|\bclean\b|harmless|virus-free|no threats|antivirus/i,
    );
    expect(text).not.toMatch(/\b(?:malware|virus|threats?) (?:was |were )?(?:detected|found)/i);
    expect(text).toMatch(changes.findings === null ? /says nothing about/ : /does not show that/);
    expect(drawn.querySelector('h2')?.textContent).toBe('Result for mod.jar');
  });

  it('says that the code was not checked instead of counting nothing', () => {
    show(states['not read at all']);
    expect(screen.getByText('The file could not be read. The code was not checked.')).toBeTruthy();
    expect(screen.getAllByText('Not run')).toHaveLength(4);
    expect(screen.getByText('Not checked')).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'Contents' })).toBeNull();
  });

  it.each<[headline: string, note: RegExp, changes: Partial<ScanResult>]>([
    ['No indicators from this list were found.', /^This is a static check/, {}],
    [
      'No indicators from this list were found in the part that was read.',
      /^Part of the file was not read/,
      { problems: [damaged] },
    ],
    [
      'Some indicators were found. They are common in ordinary files too.',
      /^This is a static check/,
      { findings: [finding('low'), finding('info')] },
    ],
    [
      'Indicators were found that can point to harmful code. Read the findings.',
      /^This is a static check/,
      { findings: [finding('low'), finding('medium')] },
    ],
    [
      'Indicators were found that can point to harmful code. Read the findings.',
      /^Part of the file was not read/,
      { findings: [finding('high')], problems: [damaged] },
    ],
  ])('has the headline "%s"', (headline, note, changes) => {
    show(changes);
    expect(screen.getByText(headline).nextElementSibling?.textContent).toMatch(note);
  });

  const counts = () =>
    within(screen.getByRole('table', { name: 'Findings by severity' }))
      .getAllByRole('row')
      .map((tr) => tr.textContent);
  const elsewhere = { evidence: [{ ...place, offset: 5 }] };

  it('counts what is listed, by severity', () => {
    show({
      findings: [
        finding('high'),
        finding('high', { id: 'NET-003', ...elsewhere }),
        finding('low', { id: 'NET-009', ...elsewhere, count: 2 }),
      ],
    });
    expect(counts()).toEqual(['High2', 'Medium0', 'Low1', 'Info0']);
    expect(screen.getByText('High findings').textContent).toBe('2 High findings');
    expect(screen.getByRole('tab', { selected: true }).textContent).toBe('Findings (3)');
    expect(panel().textContent).not.toContain('rules matched');
  });

  it('lists rules about the same code once, with all their details', () => {
    show({
      findings: [
        finding('high', { id: 'CHAIN-002', evidence: [{ ...place, rule: 'NET-006' }] }),
        finding('medium'),
        finding('low', { id: 'OBF-001', evidence: [place, ...elsewhere.evidence], count: 2 }),
      ],
    });
    expect(counts()).toEqual(['High1', 'Medium0', 'Low0', 'Info0']);
    expect(panel().textContent).toContain('3 rules matched. Those that are about the same code');
    const entry = screen.getByRole<HTMLDetailsElement>('group', { name: /^High: .* CHAIN-002$/ });
    const [first, second] = within(entry).getAllByRole<HTMLDetailsElement>('group');
    expect(first?.querySelector('summary')?.textContent).toBe(
      'Medium: Contains a fixed public IP address NET-006',
    );
    expect(first?.open).toBe(false);
    expect(first?.textContent).toContain('Found once, at a place listed above');
    expect(first?.textContent).toContain('Common legitimate uses');
    expect(second?.textContent).toContain('OBF-001');
    expect(second?.textContent).toContain('Found 2 times, also here:');
    expect(second?.textContent).toContain('offset 5');
  });

  it('shows no number that could be read as a mark when nothing matched', () => {
    show();
    expect(screen.getByText('No rule matched').querySelector('strong')).toBeNull();
    expect(counts()).toEqual(['High0', 'Medium0', 'Low0', 'Info0']);
  });

  it('opens and closes a finding by its headline', async () => {
    show({ findings: [finding('high'), finding('medium', { id: 'NET-005', ...elsewhere })] });
    const [high, medium] = screen
      .getAllByRole<HTMLDetailsElement>('group', { name: /^(High|Medium): / })
      .slice(0, 2);
    expect([high?.open, medium?.open]).toEqual([false, false]);
    await userEvent.click(screen.getByRole('heading', { name: /^Medium: / }));
    expect(medium?.open).toBe(true);
  });

  it('sums up the result and says what to do, with odd characters made visible', () => {
    const found = 'http://203.0.113.7/\u202E<b>x</b>';
    show({ findings: [finding('medium', { evidence: [{ ...place, found }] })] });
    const summary = screen.getByRole('heading', { name: 'In short' }).nextElementSibling;
    expect(summary?.textContent).toMatch(
      /can use the server http:\/\/203\.0\.113\.7\/\\u202E, which/,
    );
    const advice = screen.getByRole('heading', { name: 'What you can do' }).nextElementSibling;
    expect(advice?.textContent).toMatch(/^Do not run this file before you know why/);
    expect(advice?.nextElementSibling?.querySelectorAll('a')).toHaveLength(4);
  });

  it('sums up nothing if nothing was checked', () => {
    show(states['not read at all']);
    expect(screen.queryByRole('heading', { name: 'In short' })).toBeNull();
    expect(panel().textContent).toContain('Nothing was checked');
  });

  it('shows a finding with its reason, evidence, ordinary uses and sources', () => {
    show({ findings: [finding('medium', { count: 3 })] });
    const item = screen.getByRole('group', {
      name: 'Medium: Contains a fixed public IP address NET-006',
    });
    const text = item.textContent;
    expect(item.querySelector('summary')?.textContent).toMatch(/3 places$/);
    expect(text).toContain('Ordinary services have a name.');
    expect(text).toContain(
      'http://203.0.113.7/in com/example/A.class, method run(String, int[]), offset 1,204',
    );
    expect(text).toContain('and 2 more');
    expect(text).toContain('Common legitimate uses');
    for (const link of within(item).getAllByRole<HTMLAnchorElement>('link')) {
      expect(link.href).toMatch(/^https:/);
      expect([link.rel, link.target]).toEqual(['noopener noreferrer', '_blank']);
    }
  });

  it('orders by severity', () => {
    const drawn = show({
      findings: [
        finding('info', { id: 'NET-001' }),
        finding('low', { id: 'EXEC-001' }),
        finding('high', { id: 'NET-003' }),
      ],
    });
    expect([...drawn.querySelectorAll('h4')].map((h4) => h4.id)).toEqual([
      ...['finding-NET-003', 'finding-EXEC-001', 'finding-NET-001'],
    ]);
  });

  it('names the parts of a combined finding and how texts were hidden', () => {
    show({
      findings: [
        finding('high', {
          id: 'CHAIN-006',
          evidence: [
            { ...place, rule: 'NET-006', hiding: 'characters' },
            { ...place, rule: 'NET-005', hiding: 'base64' },
          ],
        }),
      ],
    });
    const text = panel().textContent;
    expect(text).toContain('NET-006: http://203.0.113.7/ (hidden as single characters)');
    expect(text).toContain('NET-005: http://203.0.113.7/ (hidden with Base64)');
  });

  it('shows the way to each part, the hidden form, and code that nothing starts', () => {
    const way = ['com/example/Main.run()V', 'com/example/Net.get(Ljava/lang/String;)V'];
    const decoded: Evidence = { ...place, hiding: 'method', from: '"\u0012abc"', way };
    show({
      findings: [
        finding('low', { id: 'CHAIN-002', link: 'calls', unreached: true, evidence: [decoded] }),
      ],
    });
    const text = panel().textContent;
    expect(text).toContain('one method leads to all of them');
    expect(text).toContain('It counts one step less for that.');
    expect(text).toContain('(decrypted by a method of the file)decoded from "\\u0012abc"in com/');
    expect(text).toContain('called through Main.run() → Net.get()');
  });

  it('says who published an indicator, and does not say that this is what the file is', () => {
    const evidence = [{ ...place, found: 'NtProfileIndex', report: 'silentnet' }];
    show({ findings: [finding('high', { id: 'IOC-001', evidence })] });
    const text = panel().textContent;
    expect(text).toContain(
      'NtProfileIndexpublished for SilentNet by SonicWall, 20 Nov 2026in com/',
    );
    expect(text).toContain('has something in common with files that researchers reported');
    expect(text).not.toMatch(/\b(?:is|contains) SilentNet/);
    cleanup();
    const unknown = [{ ...place, report: 'newer' }];
    show({ findings: [finding('high', { id: 'IOC-001', evidence: unknown })] });
    expect(panel().textContent).toContain('published in a report this page does not know');
  });

  it('says when parts are only close to each other', () => {
    show({ findings: [finding('high', { id: 'CHAIN-002', link: 'place' })] });
    expect(panel().textContent).toContain('The parts are close to each other in the file.');
  });

  it('gives no path for something that concerns the whole file', () => {
    const whole = { ...place, path: '', method: null, offset: null, found: 'a, b' };
    show({ findings: [finding('low', { id: 'OBF-005', evidence: [whole] })] });
    expect(panel().textContent).toContain('a, babout the whole file');
  });

  it('draws evidence as text, never as markup or links', () => {
    const attack = '<img src=x onerror=alert(1)><a href="https://example.com">x</a>';
    const hostile: Evidence = {
      ...{
        path: `${attack}\u202E.class`,
        kind: 'text',
        found: `${attack}\u202E\u0000\n`,
        hiding: null,
      },
      ...{ method: `${attack}(\u2066)V`, offset: 0 },
      ...{ from: `${attack}\u202E`, way: [`${attack}\u202E`, attack] },
    };
    const drawn = show({ findings: [finding('high', { evidence: [hostile] })] });
    expect(drawn.querySelector('img')).toBeNull();
    expect(drawn.querySelector('a[href*="example.com"]')).toBeNull();
    expect(drawn.textContent).toContain(`${attack}\\u202E\\u0000\\u000A`);
    expect(drawn.textContent).toContain(`in ${attack}\\u202E.class, method ${attack}(\\u2066)V`);
    expect(drawn.textContent).not.toMatch(/[\u202E\u2066\0]/);
  });

  it('puts the declared identity into the facts, once', () => {
    show({ descriptors: [fabric] });
    openTab('Details');
    expect(row('Type')).toBe('TypeFabric mod');
    expect(row('Id')).toBe('Idexample');
    expect(row('Authors')).toBe('AuthorsA, B');
    expect(screen.getAllByRole('row', { name: /^Version/ })).toHaveLength(1);
    expect(row('Description')).toBe('DescriptionFirst line\nsecond \\u202Eline');
    expect(row('Dependencies')).toBe('Dependenciesdepends: minecraft 26.1');
  });

  it('shows every metadata file of a jar for several loaders', () => {
    show({ descriptors: [fabric, forge] });
    openTab('Details');
    expect(screen.getByRole('row', { name: 'Type Fabric mod, Forge mod' })).toBeTruthy();
    expect(screen.getByRole('row', { name: 'Version 1.0, 1.1' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Fabric mod: fabric.mod.json' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Forge mod: META-INF/mods.toml' })).toBeTruthy();
    expect(screen.getByText(/^Warning: Not all of it was read\. Line 3/)).toBeTruthy();
    expect(screen.getByText('Long texts and lists were cut.')).toBeTruthy();
  });

  it('says when there is no metadata', () => {
    show();
    openTab('Details');
    expect(row('Type')).toBe('TypeNo mod or plugin metadata found');
    expect(screen.queryByRole('heading', { name: 'Declared metadata' })).toBeNull();
  });

  it('draws metadata as text, never as markup or links', () => {
    const attack = '<img src=x onerror=alert(1)>';
    const hostile = { ...mod, id: attack, name: attack, description: 'https://evil.example/' };
    const drawn = show({ descriptors: [{ ...fabric, mods: [hostile] }] }, `${attack}\u202E.jar`);
    openTab('Details');
    expect(drawn.querySelector('img')).toBeNull();
    expect(row('File')).toBe(`File${attack}\\u202E.jar`);
    expect(drawn.querySelector('a[href*="evil"]')).toBeNull();
  });

  it('copies each hash and links the SHA-256 to VirusTotal', async () => {
    show();
    openTab('Details');
    const user = userEvent.setup();
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('isSecureContext', true);
    vi.spyOn(navigator, 'clipboard', 'get').mockReturnValue({ writeText } as never);
    for (const name of ['SHA-256', 'SHA-1', 'MD5']) {
      const details = within(screen.getByRole('tabpanel'));
      await user.click(details.getByRole('button', { name: `Copy ${name}` }));
      expect(await details.findByRole('button', { name: `Copied ${name}` })).toBeTruthy();
    }
    expect(writeText.mock.calls.flat()).toEqual([
      ...['a'.repeat(64), 'b'.repeat(40), 'c'.repeat(32)],
    ]);
    vi.unstubAllGlobals();

    const links = screen.getAllByRole<HTMLAnchorElement>('link', { name: /VirusTotal/ });
    expect(links).toHaveLength(1);
    for (const link of links) {
      expect(link.href).toBe(`https://www.virustotal.com/gui/file/${'a'.repeat(64)}/detection`);
      expect([link.rel, link.target]).toEqual(['noopener noreferrer', '_blank']);
      expect(link.title).toContain('never the file');
    }
  });

  it('asks for the next file', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Scan another file' }));
    expect(onAnother).toHaveBeenCalledOnce();
  });

  it('has tabs that work with the arrow keys and keep what was opened', async () => {
    show({ findings: [finding('high')], problems: [damaged] });
    const tab = (name: RegExp) => screen.getByRole('tab', { name });
    expect(screen.getAllByRole('tab').map(({ tabIndex }) => tabIndex)).toEqual([0, -1, -1, -1]);
    const row = screen.getByRole<HTMLDetailsElement>('group', { name: /^High: / });
    await userEvent.click(screen.getByRole('heading', { name: /^High: / }));
    tab(/^Findings/).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(tab(/^Details \(1 problem\)$/));
    expect(screen.getByRole('tabpanel', { name: /^Details/ })).toBeTruthy();
    expect(screen.queryByRole('group', { name: /^High: / })).toBeNull();
    await userEvent.keyboard('{End}');
    expect(document.activeElement).toBe(tab(/^Look up/));
    await userEvent.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(tab(/^Findings/));
    expect(row.open).toBe(true);
    await userEvent.keyboard('{ArrowLeft}{Home}');
    expect(document.activeElement).toBe(tab(/^Findings/));
  });

  it('closes long lists', () => {
    const dependencies = Array.from({ length: 30 }, (_, i) => ({
      ...{ relation: 'depends', id: `m${i}`, versions: null },
    }));
    show({ descriptors: [{ ...fabric, mods: [{ ...mod, dependencies }] }] });
    openTab('Details');
    expect(screen.getByText('Show all 30').closest('details')?.open).toBe(false);
  });
});
