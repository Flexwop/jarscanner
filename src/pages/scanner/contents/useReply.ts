import { useEffect, useState } from 'react';
import type { ContentsRequest, Replies, RequestType } from '../../../scan/contents/protocol';
import type { Contents } from './contentsClient';

/**
 * Reply to a question: undefined while loading, null if there is none.
 * Keeps the last reply until the next one arrives, so lists don't flicker.
 */
export function useReply<Type extends RequestType>(
  contents: Contents,
  question: ContentsRequest & { type: Type },
): Replies[Type] | null | undefined {
  return useAnswer<ContentsRequest & { type: Type }, Replies[Type]>(contents.ask<Type>, question);
}

/** `ask` has to be a stable function */
export function useAnswer<Question, Reply>(
  ask: (question: Question) => Promise<Reply | null>,
  question: Question,
): Reply | null | undefined {
  const [reply, setReply] = useState<Reply | null>();
  // the question is a new object on every render
  const key = JSON.stringify(question);
  useEffect(() => {
    let isCurrent = true;
    void ask(JSON.parse(key) as Question).then((next) => {
      if (isCurrent) setReply(next);
    });
    return () => {
      isCurrent = false;
    };
  }, [ask, key]);
  return reply;
}
