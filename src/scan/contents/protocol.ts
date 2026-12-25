import type { AnyReplies } from '../compare/protocol';
import { hidings } from '../findings';
import type { Hiding } from '../bytecode/values';

export type ContentsRequest =
  | { type: 'entries'; query: string; from: number }
  | { type: 'texts'; query: string; hidden: boolean; from: number }
  | { type: 'addresses'; query: string; from: number }
  // by number, or by path and method of a finding
  | { type: 'class'; entry: number }
  | { type: 'class'; path: string; method: string | null }
  // by name, looked up from the entry `from`
  | ({ type: 'class'; from: number } & CallTarget)
  | { type: 'text'; entry: number }
  | { type: 'text'; path: string }
  | { type: 'members'; entry: number; members: 'fields' | 'methods'; from: number }
  | { type: 'java'; entry: number; method: number }
  // starting at `from`, or the page that contains `offset`
  | { type: 'code'; entry: number; method: number; from: number }
  | { type: 'code'; entry: number; method: number; offset: number };

/** The method can be inherited. */
export interface CallTarget {
  // `com/example/Main`
  owner: string;
  // `run()V`
  member: string;
}

export interface Page<Item> {
  items: Item[];
  from: number;
  total: number;
}

export interface EntryItem {
  entry: number;
  path: string;
  // uncompressed, as declared
  size: number;
  isClass: boolean;
  isText: boolean;
}

export interface TextItem {
  text: string;
  hiding: Hiding | null;
  from: string | null;
  path: string;
  method: string | null;
  offset: number | null;
  count: number;
}

export interface ClassItem {
  entry: number;
  path: string;
  name: string;
  // e.g. `public final class`
  kind: string;
  parent: string | null;
  interfaces: string[];
  major: number;
  sourceFile: string | null;
  fields: number;
  methods: number;
  method: number | null;
}

export interface MemberItem {
  number: number;
  modifiers: string;
  name: string;
  descriptor: string;
  // instructions, or the constant value of a field
  detail: string | null;
}

export interface CodeLine {
  offset: number;
  instruction: string;
  operands: string;
  // set if its class is in the jar
  target: CallTarget | null;
}

export interface TextFile {
  path: string;
  text: string;
  total: number;
}

export interface CodePage extends Page<CodeLine> {
  method: MemberItem;
  // null if all bytes are instructions
  damagedAt: number | null;
  // e.g. `4 to 15, continues at 18: java.io.IOException`
  handlers: string[];
  moreHandlers: number;
}

export interface JavaLine {
  // of the instruction that ends the statement, -1 if it only has brackets or a label
  offset: number;
  text: string;
  // brackets around it
  depth: number;
}

export interface JavaPage {
  lines: JavaLine[];
  // false if some part could not be followed
  complete: boolean;
  isCut: boolean;
}

export interface Replies {
  java: JavaPage;
  entries: Page<EntryItem>;
  texts: Page<TextItem> & { incomplete: boolean };
  addresses: Replies['texts'];
  class: ClassItem;
  members: Page<MemberItem>;
  code: CodePage;
  text: TextFile;
}

export type RequestType = keyof Replies;

/** null: no class or can't be read */
export interface ContentsReply {
  type: 'contents';
  id: number;
  reply: AnyReplies[keyof AnyReplies] | null;
}

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
export const isNumber = (value: unknown) => typeof value === 'number';
export const isText = (value: unknown) => typeof value === 'string';
export const orNull = (check: (value: unknown) => boolean) => (value: unknown) =>
  value === null || check(value);
export const listOf = (check: (value: unknown) => boolean) => (value: unknown) =>
  Array.isArray(value) && value.every(check);
export const shaped =
  (shape: Record<string, (value: unknown) => boolean>) =>
  (value: unknown): boolean =>
    isObject(value) && Object.entries(shape).every(([key, check]) => check(value[key]));
export const isFlag = (value: unknown) => typeof value === 'boolean';

const page = { from: isNumber, total: isNumber };
const memberShape = shaped({
  ...{ number: isNumber, modifiers: isText, name: isText, descriptor: isText },
  detail: orNull(isText),
});
const texts = shaped({
  ...page,
  incomplete: isFlag,
  items: listOf(
    shaped({
      ...{ text: isText, from: orNull(isText), path: isText, method: orNull(isText) },
      ...{ offset: orNull(isNumber), count: isNumber },
      hiding: orNull((value) => (hidings as readonly unknown[]).includes(value)),
    }),
  ),
});
const shapes: Record<RequestType, (value: unknown) => boolean> = {
  entries: shaped({
    ...page,
    items: listOf(
      shaped({ entry: isNumber, path: isText, size: isNumber, isClass: isFlag, isText: isFlag }),
    ),
  }),
  texts,
  addresses: texts,
  class: shaped({
    ...{ entry: isNumber, path: isText, name: isText, kind: isText, parent: orNull(isText) },
    ...{ interfaces: listOf(isText), major: isNumber, sourceFile: orNull(isText) },
    ...{ fields: isNumber, methods: isNumber, method: orNull(isNumber) },
  }),
  members: shaped({ ...page, items: listOf(memberShape) }),
  code: shaped({
    ...page,
    items: listOf(
      shaped({
        ...{ offset: isNumber, instruction: isText, operands: isText },
        target: orNull(shaped({ owner: isText, member: isText })),
      }),
    ),
    ...{ method: memberShape, damagedAt: orNull(isNumber) },
    ...{ handlers: listOf(isText), moreHandlers: isNumber },
  }),
  text: shaped({ path: isText, text: isText, total: isNumber }),
  java: shaped({
    lines: listOf(shaped({ offset: isNumber, text: isText, depth: isNumber })),
    ...{ complete: isFlag, isCut: isFlag },
  }),
};

/** see isWorkerMessage in messages.ts */
export const isReplyTo = <Type extends RequestType>(
  type: Type,
  value: unknown,
): value is Replies[Type] => shapes[type](value);

export const isContentsReply = (value: unknown): value is { id: number; reply: unknown } =>
  isObject(value) && value.type === 'contents' && isNumber(value.id);
