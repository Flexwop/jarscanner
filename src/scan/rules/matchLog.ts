import { shiftSeverity, severities, type Evidence, type Finding } from '../findings';
import { folderOf, type FactId, type Match } from './match';

const perFolder = 50;
// one example per bucket has to do from here on
const manyBuckets = 5000;
const maxEvidence = 20;

// one rule, severity and folder
interface Bucket {
  id: FactId;
  folder: string;
  matches: Match[];
  count: number;
}

export interface RulePlaces {
  evidence: Evidence[];
  isComplete: boolean;
}

/** together at most one step down */
export interface Context {
  isExpected: (match: Match) => boolean;
  isUnreached: (match: Match) => boolean;
}

/** Capped per folder, so thousands of matches in one place can't push out a single one elsewhere. */
export class MatchLog {
  readonly #buckets = new Map<string, Bucket>();

  add(match: Match): void {
    const folder = folderOf(match.evidence.path);
    const key = `${match.id} ${match.severity} ${folder}`;
    let bucket = this.#buckets.get(key);
    if (!bucket) {
      bucket = { id: match.id, folder, matches: [], count: 0 };
      this.#buckets.set(key, bucket);
    }
    bucket.count += 1;
    const cap = this.#buckets.size < manyBuckets ? perFolder : 1;
    if (bucket.matches.length < cap) bucket.matches.push(match);
  }

  *matches(): Generator<Match> {
    for (const { matches } of this.#buckets.values()) yield* matches;
  }

  // for comparing two files
  places(): Map<string, RulePlaces> {
    const places = new Map<string, RulePlaces>();
    for (const { id, matches, count } of this.#buckets.values()) {
      const known = places.get(id) ?? { evidence: [], isComplete: true };
      places.set(id, known);
      for (const { evidence } of matches) known.evidence.push(evidence);
      known.isComplete &&= matches.length === count;
    }
    return places;
  }

  findings(isRule: (id: FactId) => boolean, context: Context): Finding[] {
    const byRule = new Map<FactId, { count: number; reached: boolean; matches: Match[] }>();
    for (const { id, matches, count } of this.#buckets.values()) {
      if (!isRule(id)) continue;
      const rule = byRule.get(id) ?? { count: 0, reached: false, matches: [] };
      byRule.set(id, rule);
      rule.count += count;
      // beyond the cap we don't know if one is reachable
      const all = matches.length === count;
      for (const match of matches) {
        const unreached = all && context.isUnreached(match);
        rule.reached ||= !unreached;
        const lower = unreached || context.isExpected(match);
        const severity = lower ? shiftSeverity(match.severity, -1) : match.severity;
        // reachable places first
        if (unreached) rule.matches.push({ ...match, severity });
        else rule.matches.unshift({ ...match, severity });
      }
    }
    return [...byRule].map(([id, { count, reached, matches }]) => {
      const sorted = matches.sort(
        (a, b) => severities.indexOf(a.severity) - severities.indexOf(b.severity),
      );
      const evidence: Evidence[] = sorted.slice(0, maxEvidence).map((match) => match.evidence);
      const severity = sorted[0]?.severity ?? 'info';
      return { id, severity, count, evidence, ...(!reached && { unreached: true }) };
    });
  }
}
