import { describe, expect, it } from 'vitest';
import type { Finding, Severity } from '../../../scan/findings';
import { stepsFor } from './steps';

const finding = (id: string, severity: Severity): Finding => ({
  ...{ id, severity, count: 1, evidence: [] },
});

describe('the steps after running a file', () => {
  it('names only what was found, between cutting the network and a full scan', () => {
    const steps = stepsFor([finding('CRED-003', 'high'), finding('CRED-005', 'high')]);
    expect(steps.map(({ text }) => text.split(':')[0])).toEqual([
      expect.stringMatching(/^Disconnect/),
      'Discord',
      'Crypto wallets',
      expect.stringMatching(/^Then run/),
    ]);
  });

  it('gives none for findings that are common', () => {
    expect(stepsFor([finding('CRED-003', 'low')])).toEqual([]);
    expect(stepsFor([])).toEqual([]);
  });

  it('names each step once', () => {
    const steps = stepsFor(['CRED-001', 'CRED-016', 'CRED-020'].map((id) => finding(id, 'high')));
    expect(steps.map(({ key }) => key)).toEqual(['offline', 'microsoft', 'scan']);
  });

  it('never sounds like a verdict', () => {
    const every = [
      ...['CRED-001', 'CRED-006', 'CRED-012', 'PERSIST-006', 'PERSIST-007', 'DEF-001'],
      ...['DEF-009', 'EXEC-010', 'CRED-021', 'CRED-022', 'DEF-012', 'DEF-021'],
    ];
    const steps = stepsFor(every.map((id) => finding(id, 'high')));
    const text = steps.map((step) => step.text).join(' ');
    expect(text.replaceAll('full virus scan', '')).not.toMatch(
      /\b(?:safe|clean|secure|trusted|verified|malware|virus|threats?|infected|harmless)\b|!/i,
    );
  });
});
