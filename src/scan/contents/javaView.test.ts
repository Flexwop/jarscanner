import { describe, expect, it } from 'vitest';
import { codeClass, type CodeBuilder } from '../../test/codeBuilder';
import { parseClass } from '../classfile/classFile';
import { javaView } from './javaView';

function view(method: string, body: (code: CodeBuilder) => void) {
  const parsed = parseClass(codeClass('a/Main', { [method]: body }));
  if (!parsed.ok) throw new Error('no class');
  const { classFile } = parsed;
  const member = classFile.methods[0];
  const code = member?.attributes.find((attribute) => attribute.kind === 'Code');
  if (!member || !code) throw new Error('no code');
  const page = javaView(classFile, member, code);
  return { ...page, text: page.lines.map((line) => line.text) };
}

describe('javaView', () => {
  it('writes calls with their arguments', () => {
    const { text, complete } = view('static run()V', (code) =>
      code
        .callStatic('java/lang/Runtime', 'getRuntime', '()Ljava/lang/Runtime;')
        .text('calc')
        .call('java/lang/Runtime', 'exec', '(Ljava/lang/String;)Ljava/lang/Process;')
        .op(0x57, 0xb1),
    );
    expect(text).toEqual(['Runtime.getRuntime().exec("calc");', 'return;']);
    expect(complete).toBe(true);
  });

  it('joins new, dup and the constructor call', () => {
    const { text } = view('static run(Ljava/lang/String;)V', (code) =>
      code
        .create('java/net/URL')
        .op(0x2a)
        .construct('java/net/URL', '(Ljava/lang/String;)V')
        .op(0x4c, 0xb1),
    );
    expect(text).toEqual(['var1 = new URL(arg1);', 'return;']);
  });

  // iload_0
  const flag = (code: CodeBuilder, slot = 0) => code.op(0x1a + slot);
  const exit = (code: CodeBuilder) => code.callStatic('a/B', 'stop');

  it('builds if and else', () => {
    // iload_0, ifeq 13, call, goto 16, call, return
    const { text } = view('static run(Z)V', (code) => {
      code.op(0x1a, 0x99, 0, 9).callStatic('a/B', 'yes').op(0xa7, 0, 6);
      code.callStatic('a/B', 'no').op(0xb1);
    });
    expect(text).toEqual(['if (arg1) {', 'B.yes();', '} else {', 'B.no();', '}', 'return;']);
  });

  it('joins conditions and choices', () => {
    // return arg1 && !arg2
    const { text } = view('static run(ZZ)Z', (code) =>
      flag(flag(code).op(0x99, 0, 11), 1).op(0x9a, 0, 7, 0x04, 0xa7, 0, 4, 0x03, 0xac),
    );
    expect(text).toEqual(['return arg1 && !arg2;']);
    // B.use(arg1 ? 5 : arg2)
    const { text: choice } = view('static run(ZI)V', (code) =>
      flag(code).op(0x99, 0, 7, 0x08, 0xa7, 0, 4, 0x1b).callStatic('a/B', 'use', '(I)V').op(0xb1),
    );
    expect(choice).toEqual(['B.use(arg1 ? 5 : arg2);', 'return;']);
  });

  it('builds loops, also those with the condition at the end', () => {
    // while (arg1 > 0) arg1 -= 1;
    const { text } = view('static run(I)V', (code) =>
      code.op(0x1a, 0x9e, 0, 9, 0x84, 0, -1, 0xa7, 0xff, 0xf9, 0xb1),
    );
    expect(text).toEqual(['while (arg1 > 0) {', 'arg1 -= 1;', '}', 'return;']);
    const { text: late } = view('static run(I)V', (code) =>
      code.op(0xa7, 0, 6, 0x84, 0, -1, 0x1a, 0x9d, 0xff, 0xfc, 0xb1),
    );
    expect(late).toEqual(['while (arg1 > 0) {', 'arg1 -= 1;', '}', 'return;']);
    const { text: atLeastOnce } = view('static run(I)V', (code) =>
      code.op(0x84, 0, -1, 0x1a, 0x9d, 0xff, 0xfc, 0xb1),
    );
    expect(atLeastOnce).toEqual(['do {', 'arg1 -= 1;', '} while (arg1 > 0);', 'return;']);
  });

  it('builds switch and catch', () => {
    // lookupswitch at 1, 2 bytes of padding, default 32, case 7 to 20
    const { text } = view('static run(I)V', (code) =>
      exit(code.op(0x1a, 0xab, 0, 0, 0, 0, 0, 25, 0, 0, 0, 1, 0, 0, 0, 7, 0, 0, 0, 19))
        .op(0xa7, 0, 3)
        .op(0xb1),
    );
    expect(text).toEqual(['switch (arg1) {', 'case 7:', 'B.stop();', '}', 'return;']);
    const { text: caught } = view('static run()V', (code) =>
      exit(code).op(0xa7, 0, 4, 0x4b, 0xb1).catching(0, 3, 6, 'java/io/IOException'),
    );
    expect(caught).toEqual(['try {', 'B.stop();', '} catch (IOException var0) {', '}', 'return;']);
  });

  it('keeps a jump into the middle of a loop as a goto', () => {
    // if (arg1) goto 7; L4: iinc; L7: iload_1, ifne 4
    const { text } = view('static run(ZI)V', (code) =>
      code.op(0x1a, 0x9a, 0, 6, 0x84, 1, 1, 0x84, 1, 2, 0x1b, 0x9a, 0xff, 0xf9, 0xb1),
    );
    expect(text).toEqual([
      ...['if (arg1) goto L7;', 'L4:', 'arg2 += 1;', 'L7:', 'arg2 += 2;'],
      ...['if (arg2 != 0) goto L4;', 'return;'],
    ]);
  });

  it('keeps the order of what is called', () => {
    // x = B.a(); B.stop(); return x + arg1, with the first value left on the stack
    const { text } = view('static run(I)I', (code) =>
      exit(code.callStatic('a/B', 'a', '()I')).op(0x1a, 0x60, 0xac),
    );
    expect(text).toEqual(['t1 = B.a();', 'B.stop();', 'return t1 + arg1;']);
    // B.use(new int[] {1, 2}) and arg1++ as an index
    const { text: items } = view('static run(I)V', (code) =>
      code
        .array([1, 2])
        .callStatic('a/B', 'use', '([B)V')
        .op(0x1a, 0x84, 0, 1)
        .callStatic('a/B', 'use', '(I)V')
        .op(0xb1),
    );
    expect(items).toEqual([
      ...['B.use(new byte[] { 1, 2 });', 't1 = arg1;', 'arg1 += 1;', 'B.use(t1);', 'return;'],
    ]);
  });

  it('only says which exception leads where if the brackets do not fit', () => {
    // two ranges with a call between them
    const { text } = view('static run()V', (code) =>
      exit(exit(exit(code)))
        .op(0xb1, 0x4b, 0xb1)
        .catching(0, 3, 10, null)
        .catching(6, 9, 10, null),
    );
    expect(text).toEqual([
      ...['// try, Throwable continues at L10', 'B.stop();'],
      ...['// end of the try that continues at L10', 'B.stop();'],
      ...['// try, Throwable continues at L10', 'B.stop();', 'return;'],
      ...['// end of the try that continues at L10', 'L10:'],
      ...['// catch (Throwable caught)', 'var0 = caught;', 'return;'],
    ]);
  });

  it('gives every statement the offset of its last instruction', () => {
    const { lines } = view('static run(Z)V', (code) => exit(code.op(0x1a, 0x99, 0, 6)).op(0xb1));
    expect(lines.map(({ offset, depth }) => [offset, depth])).toEqual([
      ...[
        [1, 0],
        [4, 1],
      ],
      ...[
        [-1, 0],
        [7, 0],
      ],
    ]);
  });

  it('does not take long for code made to be hard', () => {
    const start = performance.now();
    // thousands of nested ifs, jumps that cross, and a deep stack at every one
    const nested = view('static run(I)V', (code) => {
      for (let i = 0; i < 8000; i++) code.op(0x1a, 0x99, (32004 - i * 4) >> 8, 32004 - i * 4);
      code.op(0xb1, 0xb1, 0xb1, 0xb1, 0xb1);
    });
    const crossed = view('static run(I)V', (code) => {
      for (let i = 0; i < 180; i++) code.op(0x1a);
      for (let i = 0; i < 6000; i++) code.op(0x1a, 0x99, ((i * 7) % 90) >> 8, 4 + ((i * 28) % 88));
      for (let i = 0; i < 100; i++) code.op(0xb1);
    });
    const back = view('static run(I)V', (code) => {
      for (let i = 0; i < 8000; i++) code.op(0x1a, 0x99, (-1 - i * 4) >> 8, -1 - i * 4);
      code.op(0xb1);
    });
    for (const { lines } of [nested, crossed, back]) expect(lines.length).toBeLessThan(3001);
    expect(performance.now() - start).toBeLessThan(5000);
  });

  it('marks what it cannot follow', () => {
    const { complete, text } = view('static run()V', (code) => code.op(0x57, 0x4b, 0xb1));
    expect(complete).toBe(false);
    expect(text).toEqual(['var0 = ?;', 'return;']);
  });
});
