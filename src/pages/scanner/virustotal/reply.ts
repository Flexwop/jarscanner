/** replies of netlify/functions/virustotal.mts */
export type Reply = Report | { status: 'unknown-file' } | { status: Failure };

export interface Report {
  status: 'found';
  malicious: number;
  suspicious: number;
  engines: number;
  verdicts: { engine: string; result: string }[];
  // seconds since 1970
  date: number | null;
}

export const failures = [
  ...(['bad-request', 'wrong-key', 'not-allowed', 'too-many', 'timeout', 'unavailable'] as const),
] as const;

export type Failure = (typeof failures)[number];

export const keyHeader = 'x-virustotal-key';
export const hashHeader = 'x-file-sha256';
export const lookupPath = '/api/virustotal';

/** loose on purpose, VirusTotal decides what's a valid key */
export const keyShape = /^[\w-]{16,200}$/;
export const hashShape = /^[0-9a-f]{64}$/;
