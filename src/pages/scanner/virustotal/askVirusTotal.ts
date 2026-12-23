import { failures, hashHeader, keyHeader, lookupPath, type Reply, type Report } from './reply';

/** Only rejects when aborted. */
export async function askVirusTotal(
  sha256: string,
  key: string,
  signal: AbortSignal,
): Promise<Reply> {
  try {
    const answer = await fetch(lookupPath, {
      method: 'POST',
      headers: { [hashHeader]: sha256, [keyHeader]: key },
      credentials: 'omit',
      cache: 'no-store',
      signal,
    });
    const reply: unknown = await answer.json().catch(() => null);
    if (isReply(reply)) return reply;
    // Netlify's own rate limit reply
    return { status: answer.status === 429 ? 'too-many' : 'unavailable' };
  } catch (error) {
    signal.throwIfAborted();
    void error;
    return { status: 'unavailable' };
  }
}

const isCount = (value: unknown) => typeof value === 'number' && Number.isInteger(value);

function isReply(value: unknown): value is Reply {
  if (typeof value !== 'object' || value === null || !('status' in value)) return false;
  const { status } = value;
  if (status === 'unknown-file') return true;
  if (status !== 'found') return failures.some((failure) => failure === status);
  const { malicious, suspicious, engines, verdicts, date } = value as Partial<Report>;
  return (
    [malicious, suspicious, engines].every(isCount) &&
    (date === null || typeof date === 'number') &&
    Array.isArray(verdicts) &&
    verdicts.every((verdict: unknown) => {
      const { engine, result } = (verdict ?? {}) as Record<string, unknown>;
      return typeof engine === 'string' && typeof result === 'string';
    })
  );
}
