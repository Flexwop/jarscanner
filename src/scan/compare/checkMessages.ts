import { severities } from '../findings';
import {
  isFlag,
  isNumber,
  isObject,
  isReplyTo,
  isText,
  listOf,
  orNull,
  shaped,
} from '../contents/protocol';
import { isEvidence, isScanResult, isWorkerMessage, type WorkerMessage } from '../messages';
import {
  classChanges,
  classParts,
  fileChanges,
  memberChanges,
  type AnyReplies,
  type ChangesReplies,
  type CompareResult,
} from './protocol';

// see isWorkerMessage in messages.ts

const oneOf = (known: readonly unknown[]) => (value: unknown) => known.includes(value);
const countsOf = (kinds: readonly string[]) =>
  shaped(Object.fromEntries(kinds.map((kind) => [kind, isNumber])));

const isDifference = shaped({
  findings: listOf(
    shaped({
      ...{ id: isText, was: orNull(oneOf(severities)), places: listOf(isEvidence) },
      ...{ newPlaces: isNumber, gonePlaces: isNumber, isComplete: isFlag },
    }),
  ),
  classes: countsOf(classChanges),
  files: countsOf(fileChanges),
  same: countsOf(['classes', 'files']),
  ...{ initialisers: isNumber, texts: isNumber },
  manifest: listOf(shaped({ name: isText, before: orNull(isText), after: orNull(isText) })),
  starts: listOf(shaped({ change: oneOf(['added', 'removed']), kind: isText, target: isText })),
  addresses: shaped({
    ...{ items: listOf(shaped({ address: isText, path: isText })), total: isNumber },
  }),
});

const isPair = (value: unknown) =>
  Array.isArray(value) && value.length === 2 && value.every(isScanResult);

export const isCompareResult = (value: unknown): value is CompareResult =>
  shaped({ results: isPair, isSame: isFlag, difference: orNull(isDifference) })(value);

export const isCompareMessage = (value: unknown): value is WorkerMessage =>
  isObject(value) && value.type === 'compared'
    ? isCompareResult(value.result)
    : isWorkerMessage(value);

const page = { from: isNumber, total: isNumber };
const changedEntry = {
  ...{ path: isText, was: orNull(isText) },
  ...{ entry: orNull(isNumber), entryBefore: orNull(isNumber) },
};
const changesShapes: Record<keyof ChangesReplies, (value: unknown) => boolean> = {
  'changed-classes': shaped({
    ...page,
    items: listOf(
      shaped({
        ...changedEntry,
        ...{ change: oneOf(classChanges), parts: listOf(oneOf(classParts)), moreMembers: isNumber },
        members: listOf(
          shaped({
            ...{ change: oneOf(memberChanges), isField: isFlag, name: isText, descriptor: isText },
            ...{ was: orNull(isText), offset: orNull(isNumber), offsetBefore: orNull(isNumber) },
          }),
        ),
      }),
    ),
  }),
  'changed-files': shaped({
    ...page,
    items: listOf(
      shaped({
        ...changedEntry,
        ...{ change: oneOf(fileChanges), size: orNull(isNumber), sizeBefore: orNull(isNumber) },
        ...{ isText: isFlag, inside: orNull(isNumber) },
      }),
    ),
  }),
  'new-texts': (value) => isReplyTo('texts', value),
};

export function isAnyReplyTo<Type extends keyof AnyReplies>(
  type: Type,
  value: unknown,
): value is AnyReplies[Type] {
  return type in changesShapes
    ? changesShapes[type as keyof ChangesReplies](value)
    : isReplyTo(type as Exclude<Type, keyof ChangesReplies>, value);
}
