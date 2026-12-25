import { describe, expect, it } from 'vitest';
import type { Finding, Severity } from '../../scan/findings';
import { proofsOf } from './proofs';

const finding = (id: string, severity: Severity, ...found: string[]): Finding => ({
  ...{ id, severity, count: found.length },
  evidence: found.map((text) => ({
    ...{ path: 'a/B.class', kind: 'text', found: text },
    ...{ method: null, offset: null, hiding: null },
  })),
});

describe('what is shown below a finding', () => {
  it('takes one text for each rule, the parts before the combination', () => {
    const main = finding('CHAIN-001', 'high', 'send');
    const related = [finding('CRED-004', 'high', 'Login Data', 'Local State')];
    const shown = proofsOf({ main, related }).map(({ rule, place }) => [rule, place.found]);
    expect(shown).toEqual([
      ['CRED-004', 'Login Data'],
      ['CHAIN-001', 'send'],
    ]);
  });

  it('shows nothing for a Low finding', () => {
    expect(proofsOf({ main: finding('NET-005', 'low', 'x'), related: [] })).toEqual([]);
  });
});
