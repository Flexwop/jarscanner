import type { JarContents } from '../contents/jarContents';
import { shortenPlace, type Evidence, type Finding } from '../findings';
import type { FindingChange } from './protocol';
import { withoutNumbers } from './symbols';

const maxPlaces = 20;

interface Findings {
  findings: readonly Finding[];
  contents: JarContents;
}

/**
 * Offsets are ignored, one added line would move them all. `samePath` gives the path in the first
 * file.
 */
export function compareFindings(
  before: Findings,
  after: Findings,
  samePath: (path: string) => string,
): FindingChange[] {
  const keyOf = ({ path, method, found, rule }: Evidence) =>
    JSON.stringify([path, method && withoutMethodNumber(method), found, rule]);
  return after.findings.map((finding) => {
    const { id } = finding;
    const old = before.findings.find((other) => other.id === id);
    const known = placesOf(before, old);
    const now = placesOf(after, finding);
    const left = new Map<string, number>();
    for (const place of known.evidence) {
      const key = keyOf(place);
      left.set(key, (left.get(key) ?? 0) + 1);
    }
    const added = now.evidence.filter((place) => {
      const key = keyOf({ ...place, path: samePath(place.path) });
      const times = left.get(key) ?? 0;
      if (times > 0) left.set(key, times - 1);
      return times === 0;
    });
    const first = new Set(finding.evidence.map((place) => JSON.stringify(place)));
    const places = added.map(shortenPlace);
    const isFirst = (place: Evidence) => first.has(JSON.stringify(place));
    return {
      id,
      was: old?.severity ?? null,
      places: [...places.filter(isFirst), ...places.filter((place) => !isFirst(place))].slice(
        0,
        maxPlaces,
      ),
      newPlaces: added.length,
      gonePlaces: [...left.values()].reduce((sum, times) => sum + times, 0),
      isComplete: known.isComplete && now.isComplete,
    };
  });
}

// combined findings have all their places, others only the first few
function placesOf({ contents }: Findings, finding: Finding | undefined) {
  if (!finding) return { evidence: [], isComplete: true };
  return contents.places.get(finding.id) ?? { evidence: finding.evidence, isComplete: true };
}

function withoutMethodNumber(method: string): string {
  const at = method.indexOf('(');
  return at < 0 ? method : withoutNumbers(method.slice(0, at)) + method.slice(at);
}
