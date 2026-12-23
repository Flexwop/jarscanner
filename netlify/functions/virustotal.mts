import {
  hashHeader,
  hashShape,
  keyHeader,
  keyShape,
  type Failure,
  type Reply,
  type Report,
} from '../../src/pages/scanner/virustotal/reply';
import { field, isOwnPage, isTimeout, send } from '../shared/http';

// Proxy for one VirusTotal lookup. They send no CORS headers and our CSP only allows 'self'. The
// key belongs to the visitor. Don't store or log it. Headers, not the URL, so it doesn't end up in
// access logs.
const timeoutMs = 10_000;
const maxVerdicts = 10;
const maxLength = 100;

const statuses: Record<Failure, number> = {
  'bad-request': 400,
  'wrong-key': 401,
  'not-allowed': 403,
  'too-many': 429,
  unavailable: 502,
  timeout: 504,
};

export default async function lookUp(request: Request): Promise<Response> {
  if (request.method !== 'POST' || !isOwnPage(request)) return fail('bad-request');
  const hash = request.headers.get(hashHeader) ?? '';
  const key = request.headers.get(keyHeader) ?? '';
  if (!hashShape.test(hash)) return fail('bad-request');
  if (!keyShape.test(key)) return fail('wrong-key');
  try {
    // https://docs.virustotal.com/reference/file-info
    const answer = await fetch(`https://www.virustotal.com/api/v3/files/${hash}`, {
      headers: { 'x-apikey': key, accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (answer.status === 404) return send({ status: 'unknown-file' } satisfies Reply);
    if (!answer.ok) return fail(failureOf(answer.status));
    const report = readReport(await answer.json());
    return report ? send(report satisfies Reply) : fail('unavailable');
  } catch (error) {
    return fail(isTimeout(error) ? 'timeout' : 'unavailable');
  }
}

export const config = {
  path: '/api/virustotal',
  method: 'POST',
  // above the free quota, this is only here to stop scripts
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};

/** https://docs.virustotal.com/reference/errors */
function failureOf(status: number): Failure {
  if (status === 401) return 'wrong-key';
  if (status === 403) return 'not-allowed';
  if (status === 429) return 'too-many';
  return status === 504 ? 'timeout' : 'unavailable';
}

/** https://docs.virustotal.com/reference/files, of which only this leaves the function. */
function readReport(answer: unknown): Report | null {
  const attributes = field(field(answer, 'data'), 'attributes');
  const stats = field(attributes, 'last_analysis_stats');
  if (typeof stats !== 'object' || stats === null) return null;
  const count = (name: string) => {
    const value = field(stats, name);
    return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0;
  };
  const [malicious, suspicious] = [count('malicious'), count('suspicious')];
  const date = field(attributes, 'last_analysis_date');
  return {
    status: 'found',
    ...{ malicious, suspicious },
    // engines that timed out, failed or don't support the type don't count
    engines: malicious + suspicious + count('undetected') + count('harmless'),
    verdicts: readVerdicts(field(attributes, 'last_analysis_results')),
    date: typeof date === 'number' && Number.isFinite(date) ? date : null,
  };
}

function readVerdicts(results: unknown): Report['verdicts'] {
  if (typeof results !== 'object' || results === null) return [];
  return Object.entries(results)
    .filter(([, value]) => /^(?:malicious|suspicious)$/.test(String(field(value, 'category'))))
    .slice(0, maxVerdicts)
    .map(([engine, value]) => {
      const result = field(value, 'result');
      return {
        engine: engine.slice(0, maxLength),
        result: typeof result === 'string' ? result.slice(0, maxLength) : '',
      };
    });
}

const fail = (status: Failure) => send({ status }, statuses[status]);
