import { isWorse, type Evidence, type Finding } from '../../scan/findings';
import { findIndicator } from '../../scan/rules/catalogue';

export interface Entry {
  main: Finding;
  related: Finding[];
}

// these only say how a text was hidden
const aboutHiding = ['OBF-001', 'OBF-002', 'OBF-003', 'OBF-004', 'LOAD-004', 'REFL-001'];

const isCombined = ({ id }: Finding) => id.startsWith('CHAIN-');

const instructionOf = ({ path, method, offset, found }: Evidence) =>
  JSON.stringify([path, method, offset ?? found]);
const methodOf = ({ path, method }: Evidence) => JSON.stringify([path, method]);

function isWithin(
  { count, evidence }: Finding,
  known: readonly Evidence[],
  keyOf: (place: Evidence) => string,
): boolean {
  const keys = new Set(known.map(keyOf));
  return count === evidence.length && evidence.every((place) => keys.has(keyOf(place)));
}

function isPartOf(finding: Finding, main: Finding): boolean {
  const { id, evidence } = finding;
  if (main.evidence.some(({ rule }) => rule === id)) return true;
  const combined = findIndicator(main.id)?.combines;
  if (!combined && !isCombined(main)) return false;
  const isDetail = aboutHiding.includes(id);
  if (!combined?.includes(id) && !isDetail) return false;
  // same methods only, elsewhere it may be unrelated
  if (isWithin(finding, main.evidence, methodOf)) return true;
  const instructions = new Set(main.evidence.map(instructionOf));
  return isDetail && evidence.some((place) => instructions.has(instructionOf(place)));
}

function entryFor(finding: Finding, entries: readonly Entry[]): Entry | undefined {
  // CHAIN-006 only says that a text was hidden
  if (isCombined(finding) && finding.id !== 'CHAIN-006') return undefined;
  const possible = entries.filter(({ main }) => !isWorse(finding.severity, main.severity));
  return (
    (isCombined(finding) ? undefined : possible.find(({ main }) => isPartOf(finding, main))) ??
    possible.find(({ main }) => isWithin(finding, main.evidence, instructionOf))
  );
}

/** `findings` come sorted by severity, combined ones first */
export function groupFindings(findings: readonly Finding[]): Entry[] {
  const entries: Entry[] = [];
  for (const finding of findings) {
    const entry = entryFor(finding, entries);
    if (entry) entry.related.push(finding);
    else entries.push({ main: finding, related: [] });
  }
  return entries;
}

const contentOf = ({ path, method, offset, found, hiding, from, field }: Evidence) =>
  JSON.stringify([path, method, offset, found, hiding, from, field]);

export function otherPlaces({ evidence }: Finding, { main }: Entry): Evidence[] {
  const known = new Set(main.evidence.map(contentOf));
  return evidence.filter((place) => !known.has(contentOf(place)));
}
