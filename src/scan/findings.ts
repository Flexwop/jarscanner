import type { Hiding } from './bytecode/values';
import { cutName } from './extract/excerpt';

/** order matters, also used on the page */
export const severities = ['high', 'medium', 'low', 'info'] as const;

export type Severity = (typeof severities)[number];

export const hidings = [
  ...(['characters', 'base64', 'hex', 'invisible', 'method', 'pieces'] as const),
] as const satisfies Hiding[];

export const evidenceKinds = ['call', 'text', 'file', 'metadata', 'method'] as const;

export type EvidenceKind = (typeof evidenceKinds)[number];

/** all strings can come from the scanned file */
export interface Evidence {
  // e.g. `META-INF/jars/lib.jar!/com/example/A.class`
  path: string;
  kind: EvidenceKind;
  // called method, text or file type
  found: string;
  // name and descriptor, plus the instruction offset
  method: string | null;
  offset: number | null;
  // null: not hidden
  hiding: Hiding | null;
  // hidden form in the file, if there is one to show
  from?: string;
  field?: string;
  // rule of this part in a combined finding
  rule?: string;
  // see rules/published.ts
  report?: string;
  // calls leading here, for combined findings
  way?: string[];
}

export interface Finding {
  id: string;
  // severity after looking at the context
  severity: Severity;
  count: number;
  evidence: Evidence[];
  // nothing starts this code, severity is one step lower
  unreached?: boolean;
  link?: Link;
}

/**
 * flow: the secret was followed between the parts
 * calls: one method leads to all parts
 * place: only close to each other
 */
export const links = ['flow', 'calls', 'place'] as const;

export type Link = (typeof links)[number];

export const isWorse = (a: Severity, b: Severity) => severities.indexOf(a) < severities.indexOf(b);

export function shiftSeverity(severity: Severity, steps: 1 | -1): Severity {
  return severities[severities.indexOf(severity) - steps] ?? severity;
}

export const shortenPlace = (place: Evidence): Evidence => ({
  ...place,
  path: cutName(place.path),
  found: cutName(place.found),
  ...(place.way && { way: place.way.map(cutName) }),
  method: place.method === null ? null : cutName(place.method),
});
