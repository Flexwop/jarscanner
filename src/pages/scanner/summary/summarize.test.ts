import { describe, expect, it } from 'vitest';
import { severities, type Evidence, type Finding, type Severity } from '../../../scan/findings';
import { indicatorGroups } from '../../../scan/rules/catalogue';
import { groupFindings } from '../entries';
import { adviceFor, adviceForUnread } from './advice';
import { summarize } from './summarize';

const place: Evidence = {
  ...{ path: 'a/A.class', kind: 'text', found: 'x', method: 'run()V', offset: 1, hiding: null },
};
const finding = (
  id: string,
  severity: Severity,
  parts: Partial<Evidence>[] = [{}],
  changes: Partial<Finding> = {},
): Finding => {
  const evidence = parts.map((part, offset) => ({ ...place, offset, ...part }));
  return { id, severity, count: evidence.length, evidence, ...changes };
};
const texts = (...findings: Finding[]) =>
  summarize(groupFindings(findings)).map((sentence) =>
    sentence.map((part) => (typeof part === 'string' ? part : `‘${part.code}’`)).join(''),
  );
const text = (...findings: Finding[]) => texts(...findings).join(' ');

const everyRule = indicatorGroups.flatMap(({ indicators }) => indicators).map(({ id }) => id);

describe('summarize', () => {
  it('names the address code is loaded from', () => {
    const parts = [{ rule: 'NET-006', found: '203.0.113.66' }, { rule: 'LOAD-002' }];
    expect(text(finding('CHAIN-002', 'high', parts))).toBe(
      'The code in this file can download code from ‘203.0.113.66’ and run it.',
    );
    const url = 'cmd /c "http://203.0.113.7:8080/dl?a=1"';
    expect(text(finding('CHAIN-003', 'high', [{ rule: 'NET-006', found: url }]))).toBe(
      'The code in this file can download a file from ‘http://203.0.113.7:8080/dl?a=1’ and start it as a program.',
    );
  });

  it('leaves out what is put in behind a text while the code runs', () => {
    expect(text(finding('NET-005', 'medium', [{ found: 'https://pastebin.com/raw/\u0001' }]))).toBe(
      'The code in this file can read a text from ‘https://pastebin.com/raw/’.',
    );
  });

  it('does not say what an ordinary address is for', () => {
    const parts = [{ found: 'https://repo.example.com/' }, { rule: 'LOAD-002' }];
    expect(text(finding('CHAIN-002', 'medium', parts))).toBe(
      'The code in this file can download code from the internet and run it; the address ‘https://repo.example.com/’ is in the same part of the code.',
    );
    expect(text(finding('CHAIN-001', 'medium', [{ rule: 'CRED-001' }, ...parts]))).toBe(
      'The code in this file can read the sign-in token of the running game, and send what it finds over the internet.',
    );
  });

  it('names where a token goes that was followed', () => {
    const parts = [
      { rule: 'CRED-001' },
      { rule: 'NET-001', kind: 'call' as const },
      { found: 'https://files.example.invalid/?t=\u0001' },
    ];
    expect(text(finding('CHAIN-001', 'high', parts, { link: 'flow' }))).toBe(
      'The code in this file can read the sign-in token of the running game, and send what it finds to ‘https://files.example.invalid/?t=’.',
    );
  });

  it('puts together what is read and where it can go', () => {
    expect(
      text(
        finding('CHAIN-001', 'high', [{ rule: 'CRED-002' }, { rule: 'NET-001' }]),
        finding('NET-003', 'high', [{}]),
        finding('CRED-003', 'high'),
        finding('CRED-005', 'high'),
      ),
    ).toBe(
      'The code in this file can read the account files of Minecraft launchers, the sign-in of the Discord app and the files of cryptocurrency wallets, and send what it finds to a Discord webhook.',
    );
  });

  it('says that nothing starts the code, if that is known', () => {
    expect(text(finding('SPY-002', 'medium', [{}], { unreached: true }))).toMatch(
      /whole screen, but nothing was found that starts this part of it\.$/,
    );
  });

  it('has at most four sentences and counts what is left', () => {
    const many = ['SPY-002', 'DEF-001', 'MAN-001', 'REFL-002', 'NET-004'].map((id, index) =>
      finding(id, 'high', [{ path: `${index}.class` }]),
    );
    const all = texts(...many);
    expect(all).toHaveLength(4);
    expect(all.filter((sentence) => sentence.startsWith('It can also'))).toHaveLength(2);
    expect(all[3]).toBe('2 more findings are listed below as High or Medium.');
    expect(texts(...many.slice(0, 4))).toHaveLength(4);
  });

  it('is calm about what ordinary files can do, and says so', () => {
    expect(text(finding('EXEC-001', 'low'), finding('NET-001', 'info', [{ offset: 5 }]))).toBe(
      'The code in this file can start other programs and connect to the internet. Many ordinary mods and plugins can do this too.',
    );
    expect(text(finding('META-003', 'info'))).toMatch(
      /^What matched is about how the file is made/,
    );
    expect(text()).toMatch(/^No rule matched, so there is nothing to sum up\. /);
  });

  it('has something to say for a rule of a newer worker', () => {
    expect(text(finding('NEW-001', 'high'))).toBe(
      '1 more finding is listed below as High or Medium.',
    );
    expect(text(finding('constructor', 'high'))).toMatch(/^1 more finding/);
  });

  it.each(everyRule)('hedges and stays short: %s', (id) => {
    const long = { found: `https://203.0.113.9/${'a'.repeat(300)}`, path: 'p/'.repeat(200) };
    for (const severity of severities) {
      const all = texts(finding(id, severity, [long]));
      expect(all.length).toBeGreaterThan(0);
      expect(all.length).toBeLessThanOrEqual(4);
      for (const sentence of all) {
        expect(sentence).toMatch(/^[A-Z0-9].*\.$/);
        expect(sentence.length).toBeLessThan(330);
      }
      // "can", not "does"
      expect(all.join(' ')).not.toMatch(
        /\b(?:will|steals?|does|is|are) (?:your|steal|send|download)/,
      );
    }
  });
});

// "virus scan" is allowed, it's something the reader can do
const forbidden =
  /\b(?:un)?safe(?:ly|ty)?\b|\b(?:clean|secure|trusted|verified|malware|virus|antivirus|threats?|infected|harmless)\b|!/i;
const withoutScan = (value: string) => value.replaceAll('a full virus scan', '');

it('never sounds like a verdict, whatever was found', () => {
  const summaries = everyRule.flatMap((id) => severities.map((by) => text(finding(id, by))));
  const advice = [...severities, null].map(adviceFor).concat(adviceForUnread);
  const titles = advice.flatMap(({ sources }) => sources.map(({ title }) => title));
  const texts = advice.flatMap(({ lead, text: rest }) => [lead ?? '', rest]);
  for (const value of [text(), ...summaries, ...texts, ...titles]) {
    expect(withoutScan(value)).not.toMatch(forbidden);
  }
});

describe('the advice', () => {
  it('is there for every severity, with sources where it asks for more than caution', () => {
    for (const severity of [...severities, null]) {
      const { text: advice, sources } = adviceFor(severity);
      expect(advice).toMatch(/^[A-Z].*\.$/);
      expect(sources.length > 0).toBe(severity === 'high' || severity === 'medium');
      for (const { url } of sources) expect(url).toMatch(/^https:/);
    }
    expect(adviceFor('high').lead).toBe('Do not run this file.');
    expect(adviceFor('high').text).toMatch(/from another device.*sign out.*virus scan/);
    expect(adviceFor(null).lead).toMatch(/does not mean that the file is fine/);
    // would sound like an all-clear alone
    expect([adviceFor('low').lead, adviceFor('info').lead]).toEqual([null, null]);
    expect(adviceForUnread.lead).toMatch(/^Nothing was checked/);
  });
});
