import { describe, expect, it } from 'vitest';
import type { Evidence, Finding, Severity } from '../../scan/findings';
import { groupFindings, otherPlaces } from './entries';

const at = (offset: number | null, changes: Partial<Evidence> = {}): Evidence => ({
  ...{ path: 'a/A.class', kind: 'text', found: 'x', method: 'run()V', offset, hiding: null },
  ...changes,
});
const finding = (
  id: string,
  severity: Severity,
  evidence: Evidence[],
  count = evidence.length,
): Finding => ({ id, severity, count, evidence });
const shape = (findings: Finding[]) =>
  groupFindings(findings).map(({ main, related }) => [main.id, ...related.map(({ id }) => id)]);

const download = finding('CHAIN-002', 'high', [
  at(1, { rule: 'NET-006' }),
  at(9, { rule: 'LOAD-002', kind: 'call' }),
]);

describe('groupFindings', () => {
  it('puts the parts, the hiding and the same text below the combined finding', () => {
    expect(
      shape([
        download,
        finding('CHAIN-006', 'high', [at(1, { rule: 'NET-006' })]),
        finding('NET-006', 'high', [at(1)]),
        finding('LOAD-001', 'high', [at(5)]),
        finding('LOAD-002', 'low', [at(9)]),
        finding('OBF-001', 'low', [at(1), at(70, { path: 'b/B.class' })]),
        finding('OBF-003', 'low', [at(3)]),
      ]),
    ).toEqual([
      ['CHAIN-002', 'CHAIN-006', 'NET-006', 'LOAD-001', 'LOAD-002', 'OBF-001', 'OBF-003'],
    ]);
  });

  it('leaves what is somewhere else or something else on its own', () => {
    const elsewhere = { path: 'b/B.class' };
    expect(
      shape([
        download,
        finding('LOAD-001', 'high', [at(5, elsewhere)]),
        finding('SPY-002', 'medium', [at(6)]),
        finding('OBF-001', 'low', [at(1, elsewhere)]),
      ]),
    ).toEqual([['CHAIN-002'], ['LOAD-001'], ['SPY-002'], ['OBF-001']]);
  });

  it('never hides a combined finding or a more serious one below another', () => {
    const start = at(9, { rule: 'EXEC-001' });
    const chains = [finding('CHAIN-003', 'high', [start]), finding('CHAIN-005', 'high', [start])];
    expect(shape(chains)).toEqual([['CHAIN-003'], ['CHAIN-005']]);
    const weak = { ...download, severity: 'medium' } as const;
    expect(shape([finding('NET-006', 'high', [at(1)]), weak])).toEqual([
      ['NET-006'],
      ['CHAIN-002'],
    ]);
  });

  it('puts a part below the finding it is a part of, not below the first one with its place', () => {
    const text = at(4);
    expect(
      shape([
        finding('CHAIN-003', 'high', [text, at(9, { rule: 'EXEC-001' })]),
        finding('CHAIN-005', 'high', [{ ...text, rule: 'PERSIST-002' }]),
        finding('PERSIST-002', 'high', [text]),
      ]),
    ).toEqual([['CHAIN-003'], ['CHAIN-005', 'PERSIST-002']]);
  });

  it('joins two rules about the same text only if all places are known and shared', () => {
    const address = finding('NET-005', 'medium', [at(1), at(2)]);
    expect(shape([address, finding('NET-009', 'low', [at(2)])])).toEqual([['NET-005', 'NET-009']]);
    expect(shape([address, finding('NET-009', 'low', [at(2)], 30)])).toHaveLength(2);
    expect(shape([address, finding('NET-009', 'low', [at(2), at(3)])])).toHaveLength(2);
    const file = (found: string) => at(null, { method: null, found });
    expect(
      shape([finding('NET-005', 'medium', [file('a')]), finding('NET-009', 'low', [file('b')])]),
    ).toHaveLength(2);
  });

  it('keeps every finding and every place', () => {
    const other = at(70, { path: 'b/B.class' });
    const odd = finding('OBF-001', 'low', [at(1), { ...at(1), found: 'longer' }, other]);
    const [entry] = groupFindings([download, odd]);
    if (!entry) throw new Error('no entry');
    expect(entry.related).toEqual([odd]);
    expect(otherPlaces(odd, entry).map(({ found, path }) => [found, path])).toEqual([
      ['longer', 'a/A.class'],
      ['x', 'b/B.class'],
    ]);
  });
});
