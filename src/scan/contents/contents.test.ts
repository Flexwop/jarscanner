// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { attribute, buildClass, member, u1, u2, u4, utf8 } from '../../test/classBuilder';
import { codeClass, type CodeBuilder } from '../../test/codeBuilder';
import { ascii, buildZip, concat, type EntrySpec } from '../../test/zipBuilder';
import { helloClass } from '../classfile/fixtures/java25.fixture';
import { shapeClass } from '../classfile/fixtures/java21.fixture';
import { createHandler } from '../handleRequest';
import type { WorkerMessage } from '../messages';
import {
  isContentsReply,
  isReplyTo,
  type CodePage,
  type ContentsReply,
  type ContentsRequest,
  type Replies,
} from './protocol';

// replies go through the same check as on the page
async function open(entries: EntrySpec[]) {
  const messages: (WorkerMessage | ContentsReply)[] = [];
  const handle = createHandler((message) => messages.push(structuredClone(message)));
  const file = new File([await buildZip(entries)], 'mod.jar');
  await handle({ type: 'scan', file });
  let id = 0;
  return {
    file,
    async ask<Type extends keyof Replies>(
      question: ContentsRequest & { type: Type },
    ): Promise<Replies[Type] | null> {
      await handle({ type: 'contents', id: ++id, question });
      const message: unknown = messages.at(-1);
      if (!isContentsReply(message)) throw new Error('not a reply');
      expect(message.id).toBe(id);
      const { reply } = message;
      if (reply === null) return null;
      if (!isReplyTo(question.type, reply)) throw new Error('a reply of the wrong shape');
      return reply;
    },
  };
}
const lines = (page: CodePage | null) =>
  page?.items.map(({ offset, instruction, operands }) =>
    `${offset}: ${instruction} ${operands}`.trim(),
  );
const end = (code: CodeBuilder) => code.op(0xb1);

describe('the listing of a method', () => {
  it('equals that of javap -c, with the constants filled in', async () => {
    const { ask } = await open([
      { name: 'Hello.class', data: helloClass },
      { name: 'Shape.class', data: shapeClass },
    ]);
    // javap -c -p Hello.class, JDK 25.0.5.1
    expect(lines(await ask({ type: 'code', entry: 0, method: 0, from: 0 }))).toEqual([
      '0: aload_0',
      '1: invokespecial java/lang/Object.<init>:()V',
      '4: return',
    ]);
    expect(lines(await ask({ type: 'code', entry: 0, method: 1, from: 0 }))).toEqual([
      '0: ldc String h\u00e9llo \0 \u{1F600}',
      '2: invokestatic java/lang/IO.println:(Ljava/lang/Object;)V',
      '5: return',
    ]);
    // javap -c -p Shape.class, but javap only prints the bootstrap method's number for
    // invokedynamic
    expect(lines(await ask({ type: 'code', entry: 1, method: 0, from: 0 }))).toEqual([
      '0: aload_0',
      '1: dup',
      '2: invokestatic java/util/Objects.requireNonNull:(Ljava/lang/Object;)Ljava/lang/Object;',
      '5: pop',
      '6: astore_1',
      '7: iconst_0',
      '8: istore_2',
      '9: aload_1',
      '10: iload_2',
      '11: invokedynamic typeSwitch:(Ljava/lang/Object;I)I, chosen by java/lang/runtime/SwitchBootstraps.typeSwitch(class Shape$Circle, class Shape$Square)',
      '16: lookupswitch 0: 54, 1: 75, default: 44',
      '44: new class java/lang/MatchException',
      '47: dup',
      '48: aconst_null',
      '49: aconst_null',
      '50: invokespecial java/lang/MatchException.<init>:(Ljava/lang/String;Ljava/lang/Throwable;)V',
      '53: athrow',
      '54: aload_1',
      '55: checkcast class Shape$Circle',
      '58: astore_3',
      '59: ldc2_w double 3.141592653589793',
      '62: aload_3',
      '63: invokevirtual Shape$Circle.r:()D',
      '66: dmul',
      '67: aload_3',
      '68: invokevirtual Shape$Circle.r:()D',
      '71: dmul',
      '72: goto 92',
      '75: aload_1',
      '76: checkcast class Shape$Square',
      '79: astore 4',
      '81: aload 4',
      '83: invokevirtual Shape$Square.side:()D',
      '86: aload 4',
      '88: invokevirtual Shape$Square.side:()D',
      '91: dmul',
      '92: dreturn',
    ]);
  });

  it('covers the instructions with other operands', async () => {
    const code = (body: CodeBuilder) =>
      body
        .op(0x10, -5, 0x11, 0xff, 0, 0x84, 1, -1, 0xbc, 8, 0x99, 0, 3)
        .op(0xc4, 0x15, 1, 0, 0xc4, 0x84, 1, 0, 0xff, 0xff, 0xc8, 0, 0, 0, 5, 0xa9, 2)
        .op(0xaa, 0, 0, 0, 0, 9, 0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 7, 0, 0, 0, 8, 0xb1);
    const { ask } = await open([{ name: 'A.class', data: codeClass('A', { 'a()V': code }) }]);
    expect(lines(await ask({ type: 'code', entry: 0, method: 0, from: 0 }))).toEqual([
      ...['0: bipush -5', '2: sipush -256', '5: iinc 1, -1', '8: newarray byte', '10: ifeq 13'],
      ...['13: iload_w 256', '17: iinc_w 256, -1', '23: goto_w 28', '28: ret 2'],
      ...['30: tableswitch 1: 37, 2: 38, default: 39', '52: return'],
    ]);
  });

  it('comes in parts, and starts a little before the place that is asked for', async () => {
    const { ask } = await open([
      { name: 'A.class', data: codeClass('A', { 'a()V': (c) => end(c.op(...nops(1000))) }) },
    ]);
    const at = async (offset: number) => {
      const page = await ask({ type: 'code', entry: 0, method: 0, offset });
      return [page?.from, page?.items.length, page?.total];
    };
    expect(await at(0)).toEqual([0, 100, 1001]);
    expect(await at(500)).toEqual([490, 100, 1001]);
    expect(await at(1000)).toEqual([901, 100, 1001]);
    for (const from of [-1, NaN, 1e9, 0.5]) {
      const page = await ask({ type: 'code', entry: 0, method: 0, from });
      expect(page?.items.length).toBeGreaterThan(0);
    }
  });

  it('says where the code is damaged and what catches exceptions', async () => {
    const pool = [utf8('Code'), utf8('a'), utf8('()V')];
    const body = concat(
      ...[u2(1), u2(1), u4(3), Uint8Array.of(0, 0xfe, 0)],
      ...[u2(2), u2(0), u2(1), u2(2), u2(4), u2(0), u2(3), u2(2), u2(0), u2(0)],
    );
    const data = buildClass({ constants: pool, methods: [member(6, 7, attribute(5, body))] });
    const { ask } = await open([{ name: 'A.class', data }]);
    expect(await ask({ type: 'code', entry: 0, method: 0, from: 0 })).toMatchObject({
      damagedAt: 1,
      handlers: ['0 to 1, continues at 2: java.lang.Object', '0 to 3, continues at 2: anything'],
      moreHandlers: 0,
    });
  });
});
const nops = (count: number) => Array.from({ length: count }, () => 0);

describe('classes', () => {
  const inner = () =>
    buildZip([
      { name: 'x/B.class', data: codeClass('x/B', { 'b()V': end, 'static native n()V': end }) },
    ]);

  it('are found by the path and method of a finding, also in a jar inside the jar', async () => {
    const { ask } = await open([
      { name: 'A.class', data: codeClass('A', { 'a()V': end }) },
      { name: 'lib.jar', data: await inner() },
    ]);
    const found = await ask({
      ...{ type: 'class', path: 'lib.jar!/x/B.class', method: 'n()V' },
    });
    expect(found).toMatchObject({ name: 'x.B', entry: 2, methods: 2, method: 1, major: 52 });
    expect(await ask({ type: 'members', entry: 2, members: 'methods', from: 0 })).toEqual({
      ...{ from: 0, total: 2 },
      items: [
        { number: 0, modifiers: '', name: 'b', descriptor: '()V', detail: '1' },
        { number: 1, modifiers: 'static native', name: 'n', descriptor: '()V', detail: null },
      ],
    });
    expect(await ask({ type: 'code', entry: 2, method: 1, from: 0 })).toMatchObject({ total: 0 });
    // the outer file is read again after the nested jar
    expect(await ask({ type: 'class', entry: 0 })).toMatchObject({ name: 'A', method: null });
  });

  it('with the same path are told apart by the method', async () => {
    const { ask } = await open([
      { name: 'A.class', data: codeClass('A', { 'a()V': end }) },
      { name: 'A.class', data: codeClass('A', { 'b()V': end }) },
    ]);
    const find = (method: string) => ask({ type: 'class', path: 'A.class', method });
    expect(await find('a()V')).toMatchObject({ entry: 0, method: 0 });
    expect(await find('b()V')).toMatchObject({ entry: 1, method: 0 });
    expect(await find('c()V')).toMatchObject({ entry: 0, method: null });
  });

  it('are found by names that were cut for display', async () => {
    const name = `${'n'.repeat(400)}.class`;
    const method = `${'m'.repeat(400)}()V`;
    const { ask } = await open([{ name, data: codeClass('A', { [method]: end }) }]);
    const cut = { path: `${name.slice(0, 300)}…`, method: `${method.slice(0, 300)}…` };
    expect(await ask({ type: 'class', ...cut })).toMatchObject({ entry: 0, method: 0 });
  });

  it('show the constants that fields start with', async () => {
    const constants = [
      ...[utf8('ConstantValue'), utf8('URL'), utf8('Ljava/lang/String;'), utf8('a\u202eb')],
      concat(u1(8), u2(8)),
    ];
    const field = member(6, 7, attribute(5, u2(9)));
    const { ask } = await open([
      { name: 'A.class', data: buildClass({ constants, fields: [field] }) },
    ]);
    const page = await ask({ type: 'members', entry: 0, members: 'fields', from: 0 });
    expect(page?.items[0]).toMatchObject({ name: 'URL', detail: 'a\u202eb' });
  });

  it('that cannot be read give no answer', async () => {
    const { ask, file } = await open([
      { name: 'text.txt', data: ascii('hello') },
      { name: 'bad.class', data: ascii('hello') },
      { name: 'A.class', data: codeClass('A', { 'a()V': end }) },
    ]);
    for (const entry of [0, 1, 99, -1]) expect(await ask({ type: 'class', entry })).toBeNull();
    expect(await ask({ type: 'code', entry: 2, method: 7, from: 0 })).toBeNull();
    expect(await ask({ type: 'class', path: 'missing.class', method: null })).toBeNull();
    // file moved in the meantime
    const slice = vi.spyOn(file, 'slice').mockImplementation(() => {
      throw new DOMException('gone', 'NotReadableError');
    });
    expect(await ask({ type: 'class', entry: 2 })).toMatchObject({ name: 'A' });
    slice.mockRestore();
  });
});

describe('lists', () => {
  it('give entries sorted by path, in parts and by a search', async () => {
    const names = Array.from({ length: 250 }, (_, i) => `b/${String(i).padStart(3, '0')}.txt`);
    const { ask } = await open([
      ...names.reverse().map((name) => ({ name, data: ascii('x') })),
      { name: 'a/Main.class', data: codeClass('a/Main', { 'a()V': end }) },
    ]);
    const first = await ask({ type: 'entries', query: '', from: 0 });
    expect(first).toMatchObject({ from: 0, total: 251 });
    expect(first?.items).toHaveLength(100);
    expect(first?.items[0]).toMatchObject({ path: 'a/Main.class', isClass: true, entry: 250 });
    const last = await ask({ type: 'entries', query: '', from: 200 });
    expect(last?.items.map(({ path }) => path).at(-1)).toBe('b/249.txt');
    expect(await ask({ type: 'entries', query: 'MAIN', from: 0 })).toMatchObject({ total: 1 });
    expect(await ask({ type: 'entries', query: 'none', from: 0 })).toMatchObject({ total: 0 });
  });

  it('give each text once, with its first place and how it was hidden', async () => {
    const { ask } = await open([
      {
        name: 'A.class',
        data: codeClass('A', {
          'a()V': (code) => end(code.text('Hello World').text('Hello World')),
          'b()V': (code) => end(code.hiddenText('hidden hello')),
        }),
      },
    ]);
    const all = await ask({ type: 'texts', query: 'hello', hidden: false, from: 0 });
    expect(all).toEqual({
      ...{ from: 0, total: 2, incomplete: false },
      items: [
        {
          ...{ text: 'Hello World', hiding: null, from: null, count: 2 },
          ...{ path: 'A.class', method: 'a()V', offset: 0 },
        },
        {
          ...{ text: 'hidden hello', hiding: 'characters', from: null, count: 1 },
          ...{ path: 'A.class', method: 'b()V', offset: expect.any(Number) },
        },
      ],
    });
    const hidden = await ask({ type: 'texts', query: '', hidden: true, from: 0 });
    expect(hidden?.items.map(({ text }) => text)).toEqual(['hidden hello']);
  });

  it('show the part of a long text that matches', async () => {
    const long = `${'x'.repeat(5000)} needle ${'y'.repeat(5000)}`;
    const { ask } = await open([
      { name: 'A.class', data: codeClass('A', { 'a()V': (code) => end(code.text(long)) }) },
    ]);
    const page = await ask({ type: 'texts', query: 'needle', hidden: false, from: 0 });
    expect(page?.items[0]?.text).toMatch(/^…x+ needle y+…$/);
  });
});

describe('following a call', () => {
  const run: EntrySpec = {
    name: 'a/Main.class',
    data: codeClass(
      'a/Main',
      {
        'run()V': (code) =>
          end(
            code
              .callStatic('a/Net', 'get', '()V')
              .callStatic('java/lang/System', 'gc', '()V')
              .callStatic('a/Child', 'inherited', '()V')
              .lambda('a/Net', 'later', '()V')
              .callStatic('a/Net', 'missing', '()V'),
          ),
      },
      { parent: 'a/Child' },
    ),
  };
  const net = (...names: string[]) =>
    codeClass('a/Net', Object.fromEntries(names.map((name) => [`static ${name}()V`, end])));
  const classes: EntrySpec[] = [
    run,
    { name: 'a/Net.class', data: net('get', 'later') },
    { name: 'a/Child.class', data: codeClass('a/Child', {}, { parent: 'a/Parent' }) },
    { name: 'a/Parent.class', data: codeClass('a/Parent', { 'static inherited()V': end }) },
  ];

  it('names the method if its class is in the jar', async () => {
    const { ask } = await open(classes);
    const page = await ask({ type: 'code', entry: 0, method: 0, from: 0 });
    expect(page?.items.map(({ target }) => target && `${target.owner}.${target.member}`)).toEqual([
      ...['a/Net.get()V', null, 'a/Child.inherited()V', 'a/Net.later()V', 'a/Net.missing()V', null],
    ]);
  });

  it('finds the method, also in a parent, or at least the class', async () => {
    const { ask } = await open(classes);
    const call = (owner: string, member: string) =>
      ask({ type: 'class', owner, member, from: 0 }).then(
        (item) => item && [item.name, item.method],
      );
    expect(await call('a/Net', 'later()V')).toEqual(['a.Net', 1]);
    expect(await call('a/Child', 'inherited()V')).toEqual(['a.Parent', 0]);
    expect(await call('a/Net', 'missing()V')).toEqual(['a.Net', null]);
    expect(await call('a/Nothing', 'x()V')).toBeNull();
    expect(
      await ask({ type: 'class', owner: 'a/Net', member: 'get()V', from: NaN }),
    ).not.toBeNull();
  });

  it('prefers the class in the same jar', async () => {
    const inner = await buildZip([run, { name: 'a/Net.class', data: net('x', 'get') }]);
    const { ask } = await open([...classes, { name: 'lib.jar', data: inner }]);
    const from = (await ask({ type: 'entries', query: 'lib.jar!/a/main', from: 0 }))?.items[0]
      ?.entry;
    const item = await ask({ type: 'class', owner: 'a/Net', member: 'get()V', from: from ?? -1 });
    expect([item?.path, item?.method]).toEqual(['lib.jar!/a/Net.class', 1]);
  });

  it('ends when classes are their own parents', async () => {
    const circle = (name: string, parent: string) => ({
      ...{ name: `${name}.class`, data: codeClass(name, {}, { parent, interfaces: [name] }) },
    });
    const { ask } = await open([circle('A', 'B'), circle('B', 'A')]);
    const item = await ask({ type: 'class', owner: 'A', member: 'x()V', from: 0 });
    expect([item?.name, item?.method]).toEqual(['A', null]);
  });
});

describe('the text of an entry', () => {
  it('is given for texts only, by number or path, and cut', async () => {
    const { ask } = await open([
      { name: 'a.json', data: ascii('{"a": "ö"}') },
      { name: 'b.bin', data: Uint8Array.of(0, 1, 2, 3) },
      { name: 'C.class', data: codeClass('C', {}) },
      { name: 'long.txt', data: ascii('x'.repeat(150_000)) },
    ]);
    expect(await ask({ type: 'text', entry: 0 })).toEqual({
      ...{ path: 'a.json', text: '{"a": "ö"}', total: 10 },
    });
    expect((await ask({ type: 'text', path: 'a.json' }))?.total).toBe(10);
    for (const entry of [1, 2, 99, -1]) expect(await ask({ type: 'text', entry })).toBeNull();
    expect(await ask({ type: 'text', path: 'b.bin' })).toBeNull();
    const long = await ask({ type: 'text', entry: 3 });
    expect([long?.text.length, long?.total]).toEqual([100_000, 150_000]);
    const other = await open([
      { name: 'a.dat', data: ascii(`${'\u0001'.repeat(99)}https://pastebin.com/raw/abcd1234\0`) },
    ]);
    expect((await other.ask({ type: 'text', path: 'a.dat' }))?.text).toBe(
      'https://pastebin.com/raw/abcd1234',
    );
    const entries = await ask({ type: 'entries', query: '', from: 0 });
    expect(entries?.items.map(({ isText }) => isText)).toEqual([false, true, false, true]);
  });
});

describe('isReplyTo', () => {
  it('rejects anything of another shape', () => {
    const page = { from: 0, total: 1 };
    const item = { entry: 0, path: 'a', size: 1, isClass: true, isText: false };
    expect(isReplyTo('entries', { ...page, items: [item] })).toBe(true);
    for (const bad of [
      ...[null, [], { ...page }, { ...page, items: {} }, { ...page, from: '0', items: [] }],
      { ...page, items: [{ ...item, path: 1 }] },
      { ...page, items: [{ ...item, isClass: 'yes' }] },
    ]) {
      expect(isReplyTo('entries', bad), JSON.stringify(bad)).toBe(false);
    }
    const text = {
      ...{ text: 'a', hiding: 'base64', from: null, path: 'A', method: null, offset: null },
      count: 1,
    };
    expect(isReplyTo('texts', { ...page, incomplete: false, items: [text] })).toBe(true);
    const magic = { ...text, hiding: 'magic' };
    expect(isReplyTo('texts', { ...page, incomplete: false, items: [magic] })).toBe(false);
    const member = { number: 0, modifiers: '', name: 'a', descriptor: '()V', detail: null };
    const code = (target: unknown) => ({
      ...{ ...page, method: member, damagedAt: null, handlers: [], moreHandlers: 0 },
      items: [{ offset: 0, instruction: 'return', operands: '', target }],
    });
    expect(isReplyTo('code', code(null))).toBe(true);
    expect(isReplyTo('code', code({ owner: 'A', member: 'a()V' }))).toBe(true);
    expect(isReplyTo('code', code({ owner: 'A' }))).toBe(false);
    expect(isReplyTo('text', { path: 'a', text: 'b', total: 1 })).toBe(true);
    expect(isReplyTo('text', { path: 'a', text: null, total: 1 })).toBe(false);
    expect(isContentsReply({ type: 'contents', id: '1' })).toBe(false);
  });
});
