import type { AnyRequest, Side } from '../../../scan/compare/protocol';
import type { ContentsQuestion } from '../../../scan/messages';
import {
  isContentsReply,
  isReplyTo,
  type ContentsRequest,
  type Replies,
  type RequestType,
} from '../../../scan/contents/protocol';

export interface Contents {
  label?: string;
  // null: can't be read, or the worker is gone
  ask: <Type extends RequestType>(
    question: ContentsRequest & { type: Type },
  ) => Promise<Replies[Type] | null>;
}

export type Ask = (question: AnyRequest, side?: Side) => Promise<unknown>;

const silenceMs = 15_000;

export function connectWorker(worker: Worker): Ask {
  const waiting = new Map<number, (reply: unknown) => void>();
  let lastId = 0;
  worker.onmessage = ({ data }: MessageEvent<unknown>) => {
    if (isContentsReply(data)) waiting.get(data.id)?.(data.reply);
  };
  worker.onerror = () => {
    for (const settle of waiting.values()) settle(null);
  };
  return (question, side) =>
    new Promise((resolve) => {
      const id = ++lastId;
      const settle = (reply: unknown) => {
        clearTimeout(timer);
        waiting.delete(id);
        resolve(reply);
      };
      const timer = setTimeout(() => settle(null), silenceMs);
      waiting.set(id, settle);
      const about = side === undefined ? {} : { side };
      worker.postMessage({ type: 'contents', id, question, ...about } satisfies ContentsQuestion);
    });
}

export function contentsOf(ask: Ask, side?: Side): Contents {
  return {
    ...(side !== undefined && { label: ` (${side === 0 ? 'first' : 'second'} file)` }),
    ask: async (question) => {
      const reply = await ask(question, side);
      return isReplyTo(question.type, reply) ? reply : null;
    },
  };
}
