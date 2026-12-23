// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { codeClass, type CodeBuilder } from '../../test/codeBuilder';
import { ascii, buildZip, type EntrySpec } from '../../test/zipBuilder';
import { isContentsReply, type ContentsReply } from '../contents/protocol';
import { createHandler } from '../handleRequest';
import type { WorkerMessage } from '../messages';
import { isAnyReplyTo, isCompareResult } from './checkMessages';
import type { AnyReplies, AnyRequest, Difference, Side } from './protocol';

async function compare(before: EntrySpec[], after: EntrySpec[]) {
  const messages: (WorkerMessage | ContentsReply)[] = [];
  const handle = createHandler((message) => messages.push(structuredClone(message)));
  const file = async (entries: EntrySpec[]) => new File([await buildZip(entries)], 'mod.jar');
  await handle({ type: 'compare', files: [await file(before), await file(after)] });
  const message = messages.at(-1);
  if (message?.type !== 'compared') throw new Error(JSON.stringify(message));
  expect(isCompareResult(message.result)).toBe(true);
  return {
    ...message.result,
    async ask<Type extends keyof AnyReplies>(
      question: AnyRequest & { type: Type },
      side?: Side,
    ): Promise<AnyReplies[Type] | null> {
      await handle({ type: 'contents', id: 1, question, side });
      const reply: unknown = messages.at(-1);
      if (!isContentsReply(reply)) throw new Error('not a reply');
      if (reply.reply === null) return null;
      if (!isAnyReplyTo(question.type, reply.reply)) throw new Error('a reply of the wrong shape');
      return reply.reply;
    },
  };
}

const end = (code: CodeBuilder) => code.op(0xb1);
const start = (code: CodeBuilder) => end(code.call('java/lang/ProcessBuilder', 'start', '()V'));
const print = (text: string) => (code: CodeBuilder) => end(code.text(text).op(0x57));
const main = {
  name: 'com/example/Main.class',
  data: codeClass('com/example/Main', { 'a()V': end }),
};
const text = (name: string, content: string): EntrySpec => ({ name, data: ascii(content) });
const isZero = (counts: Record<string, number> | undefined, ...except: string[]) =>
  Object.entries(counts ?? {}).every(([name, number]) => number === 0 || except.includes(name));

const classes = { type: 'changed-classes', query: '', filter: 'main', from: 0 } as const;
const files = { type: 'changed-files', query: '', from: 0 } as const;

describe('comparing two jars', () => {
  it('says that two files are the same and scans one of them', async () => {
    const { isSame, difference, results, ask } = await compare([main], [main]);
    expect({ isSame, difference }).toEqual({ isSame: true, difference: null });
    expect(results[0]).toEqual(results[1]);
    expect(await ask(files)).toBeNull();
  });

  it('finds no difference in content when only times, order and compression changed', async () => {
    const readme = text('readme.txt', 'hello');
    const { isSame, difference } = await compare(
      [main, readme],
      [{ ...readme, stored: true, time: 0x5a21_0000 }, main],
    );
    expect(isSame).toBe(false);
    expect(difference?.same).toEqual({ classes: 1, files: 1 });
    expect(isZero(difference?.classes) && isZero(difference?.files)).toBe(true);
  });

  it('does not trust the checksums in the list of entries', async () => {
    const forged = { central: { crc32: 1 } };
    const { difference } = await compare(
      [{ ...text('a.txt', 'one'), ...forged }],
      [{ ...text('a.txt', 'two'), ...forged }],
    );
    expect(difference?.files.changed).toBe(1);
  });

  it('shows an added call in the static initialiser first, with its findings and addresses', async () => {
    const names = ['com/example/A', 'com/example/B'];
    const old = names.map((name) => codeClass(name, { 'static <clinit>()V': end, 'a()V': end }));
    const now = codeClass('com/example/B', {
      'a()V': end,
      'static <clinit>()V': (code) => end(code.callStatic('com/example/B', 'load')),
      'static load()V': (code) => start(code.text('http://203.0.113.7/x.jar').op(0x57)),
    });
    const entry = (index: number, data = old[index]): EntrySpec => ({
      name: `${names[index]}.class`,
      ...(data && { data }),
    });
    const changed = codeClass('com/example/A', { 'static <clinit>()V': end, 'a()V': print('x') });
    const { difference, ask } = await compare(
      [entry(0), entry(1)],
      [entry(0, changed), entry(1, now)],
    );
    expect(difference?.initialisers).toBe(1);
    expect(difference?.classes.changed).toBe(2);
    const address = 'http://203.0.113.7/x.jar';
    expect(difference?.addresses).toEqual({
      items: [{ address, path: 'com/example/B.class' }],
      total: 1,
    });
    const page = await ask(classes);
    expect(page?.items.map(({ path }) => path)).toEqual([
      'com/example/B.class',
      'com/example/A.class',
    ]);
    expect(page?.items[0]?.members.map(({ change, name }) => `${change} ${name}`)).toEqual([
      'changed <clinit>',
      'added load',
    ]);
    expect((await ask({ ...classes, filter: 'initialiser' }))?.total).toBe(1);
    expect((await ask({ ...classes, query: 'example/a' }))?.total).toBe(1);
    const added = difference?.findings.filter(({ was }) => was === null).map(({ id }) => id);
    expect(added).toContain('EXEC-001');
    const texts = await ask({ type: 'new-texts', query: '', from: 0 });
    expect(texts?.items.map((item) => item.text)).toEqual(['x', address]);
    const { entry: number, entryBefore } = page?.items[0] ?? {};
    const methods = async (at: number | null | undefined, side: Side) =>
      (await ask({ type: 'class', entry: at ?? -1 }, side))?.methods;
    expect(await methods(number, 1)).toBe(3);
    expect(await methods(entryBefore, 0)).toBe(2);
  });

  describe('the findings', () => {
    const jar = (methods: Parameters<typeof codeClass>[1]) => [
      { name: 'A.class', data: codeClass('A', methods) },
    ];
    const find = (difference: Difference | null, id: string) =>
      difference?.findings.find((finding) => finding.id === id);

    it('are not new when code before them was added', async () => {
      const { difference } = await compare(
        jar({ 'a()V': start }),
        jar({ 'a()V': (code) => start(code.text('more').op(0x57)) }),
      );
      expect(find(difference, 'EXEC-001')).toMatchObject({ newPlaces: 0, gonePlaces: 0 });
    });

    it('are new at another place, also for a rule that both files match', async () => {
      const { difference } = await compare(
        jar({ 'a()V': start, 'b()V': start }),
        jar({ 'a()V': (code) => start(code.call('java/lang/ProcessBuilder', 'start', '()V')) }),
      );
      const found = find(difference, 'EXEC-001');
      expect(found).toMatchObject({ newPlaces: 1, gonePlaces: 1, isComplete: true });
      expect(found?.was).not.toBeNull();
      expect(found?.places).toMatchObject([{ path: 'A.class', method: 'a()V' }]);
    });

    it('do not depend on the number of a lambda', async () => {
      const { difference } = await compare(
        jar({ 'static lambda$a$0()V': start }),
        jar({ 'static lambda$a$0()V': end, 'static lambda$a$1()V': start }),
      );
      expect(find(difference, 'EXEC-001')?.newPlaces).toBe(0);
    });
  });

  describe('jars inside the jar', () => {
    const inner = async (name: string, ...entries: EntrySpec[]): Promise<EntrySpec> => ({
      ...{ name: `META-INF/jars/${name}`, data: await buildZip(entries), stored: true },
    });
    const program = { name: 'A.class', data: codeClass('A', { 'a()V': start }) };

    it('are compared with the older version of the same library', async () => {
      const { difference, ask } = await compare(
        [await inner('lib-v1-1.0.0+a.jar', program, text('a.txt', 'one'))],
        [await inner('lib-v1-1.1.0+b.jar', program, text('a.txt', 'two'))],
      );
      expect(difference?.same.classes).toBe(1);
      expect(difference?.findings.every(({ newPlaces }) => newPlaces === 0)).toBe(true);
      expect((await ask(files))?.items).toMatchObject([
        {
          change: 'changed',
          path: 'META-INF/jars/lib-v1-1.1.0+b.jar',
          was: 'META-INF/jars/lib-v1-1.0.0+a.jar',
        },
        { change: 'changed', path: 'META-INF/jars/lib-v1-1.1.0+b.jar!/a.txt' },
      ]);
    });

    it('are one entry if they are new or only have another name', async () => {
      const same = [program, text('a.txt', 'one')];
      const { difference, ask } = await compare(
        [await inner('old.jar', ...same)],
        [
          await inner('other.jar', ...same),
          await inner('new.jar', program, text('b', 'b'), text('c', 'c')),
        ],
      );
      expect((await ask(files))?.items).toMatchObject([
        { change: 'added', path: 'META-INF/jars/new.jar', inside: 3 },
        { change: 'moved', path: 'META-INF/jars/other.jar', was: 'META-INF/jars/old.jar' },
      ]);
      expect(difference?.findings.find(({ id }) => id === 'EXEC-001')?.newPlaces).toBe(1);
    });
  });

  it('says so if entries could not be read', async () => {
    const locked = { ...text('a.txt', 'one'), central: { flags: 1 } };
    const broken = { name: 'B.class', data: ascii('\xca') };
    const { difference } = await compare(
      [locked, broken],
      [locked, { ...broken, data: ascii('\xcb') }],
    );
    expect(difference?.files.unclear).toBe(1);
    expect(difference?.classes.unclear).toBe(1);
  });

  it('lists both entries when a name is there twice', async () => {
    const { difference } = await compare([main], [main, { ...main, data: codeClass('X', {}) }]);
    expect(difference?.classes).toMatchObject({ added: 1, changed: 0 });
  });

  it('names what is started, and changes of the manifest', async () => {
    const service = 'META-INF/services/java.sql.Driver';
    const { difference } = await compare(
      [
        text('META-INF/MANIFEST.MF', 'Main-Class: a.Old\nBuilt-By: x\n'),
        text(service, 'a.Driver\n'),
      ],
      [
        text('META-INF/MANIFEST.MF', 'Premain-Class: a.New\nBuilt-By: x\n'),
        text(service, 'a.Driver\nb.Driver # more\n'),
      ],
    );
    expect(difference?.manifest).toEqual([
      { name: 'main-class', before: 'a.Old', after: null },
      { name: 'premain-class', before: null, after: 'a.New' },
    ]);
    expect(difference?.starts).toEqual([
      { change: 'removed', kind: 'main-class', target: 'a.Old' },
      { change: 'added', kind: 'premain-class', target: 'a.New' },
      { change: 'added', kind: service, target: 'b.Driver' },
    ]);
  });

  it('compares nothing if a file is not an archive', async () => {
    const messages: WorkerMessage[] = [];
    const handle = createHandler((message) => messages.push(message as WorkerMessage));
    const jar = new File([await buildZip([main])], 'a.jar');
    await handle({ type: 'compare', files: [jar, new File(['no'], 'b.jar')] });
    expect(messages.at(-1)).toMatchObject({
      type: 'compared',
      result: { isSame: false, difference: null },
    });
  });
});
