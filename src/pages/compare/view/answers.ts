import { isAnyReplyTo } from '../../../scan/compare/checkMessages';
import type { ChangesReplies, ChangesRequest } from '../../../scan/compare/protocol';
import { connectWorker, contentsOf, type Contents } from '../../scanner/contents/contentsClient';

type AskFor<Type extends keyof ChangesReplies> = (
  question: ChangesRequest & { type: Type },
) => Promise<ChangesReplies[Type] | null>;

export interface Answers {
  first: Contents;
  second: Contents;
  classes: AskFor<'changed-classes'>;
  files: AskFor<'changed-files'>;
  texts: AskFor<'new-texts'>;
}

export function connectAnswers(worker: Worker): Answers {
  const ask = connectWorker(worker);
  const changes =
    <Type extends keyof ChangesReplies>(type: Type): AskFor<Type> =>
    async (question) => {
      const reply = await ask(question);
      return isAnyReplyTo(type, reply) ? reply : null;
    };
  return {
    ...{ first: contentsOf(ask, 0), second: contentsOf(ask, 1) },
    classes: changes('changed-classes'),
    files: changes('changed-files'),
    texts: changes('new-texts'),
  };
}
