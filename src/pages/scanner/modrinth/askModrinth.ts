import { isHashReply, isNamesReply } from './checkReply';
import {
  hashHeader,
  lookupPath,
  namesHeader,
  type Failure,
  type Match,
  type NamesReply,
} from './reply';
import { sha512 } from './sha512';

export type Answer =
  | Match
  | { status: 'unknown-file'; named: NamesReply | null }
  | { status: Failure | 'unreadable-file' };

/** Names are only sent if no file matches. Only rejects when aborted. */
export async function askModrinth(
  file: Blob,
  names: readonly string[],
  signal: AbortSignal,
): Promise<Answer> {
  const hash = await sha512(file);
  signal.throwIfAborted();
  if (hash === null) return { status: 'unreadable-file' };
  const reply = await post({ [hashHeader]: hash }, isHashReply, signal);
  if (reply.status !== 'unknown-file') return reply;
  if (names.length === 0) return { status: 'unknown-file', named: null };
  const named = await post({ [namesHeader]: names.join() }, isNamesReply, signal);
  return { status: 'unknown-file', named };
}

async function post<Reply>(
  headers: Record<string, string>,
  isReply: (value: unknown) => value is Reply,
  signal: AbortSignal,
): Promise<Reply | { status: Failure }> {
  try {
    const answer = await fetch(lookupPath, {
      ...{ method: 'POST', headers, credentials: 'omit', cache: 'no-store', signal },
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
