import type { Evidence, Finding } from '../../scan/findings';
import type { Entry } from './entries';

export interface Proof {
  rule: string;
  place: Evidence;
}

const maxProofs = 4;
// these only say how a text was hidden
const aboutHiding = /^(?:OBF|REFL)-/;

/** The first thing each rule of a serious entry found, to show without opening the row. */
export function proofsOf({ main, related }: Entry): Proof[] {
  if (main.severity !== 'high' && main.severity !== 'medium') return [];
  const seen = new Set<string>();
  const proofs: Proof[] = [];
  const add = ({ id, evidence }: Finding) => {
    if (aboutHiding.test(id)) return;
    for (const place of evidence) {
      const rule = place.rule ?? id;
      if (place.found === '' || seen.has(place.found) || proofs.some((p) => p.rule === rule)) {
        continue;
      }
      seen.add(place.found);
      proofs.push({ rule, place });
    }
  };
  // the parts say more than the rule that combines them
  related.forEach(add);
  add(main);
  return proofs.slice(0, maxProofs);
}
