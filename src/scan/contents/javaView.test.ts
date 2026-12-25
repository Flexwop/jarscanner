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

  it('shows jumps with labels', () => {
    // iload_0, ifeq +5, iconst_1, ireturn, iconst_0, ireturn
    const { text } = view('static run(Z)I', (code) =>
      code.op(0x1a, 0x99, 0, 5, 0x04, 0xac, 3, 0xac),
    );
    expect(text).toEqual(['if (!arg1) goto L6;', 'return 1;', 'L6:', 'return 0;']);
  });

  it('marks what it cannot follow', () => {
    const { complete, text } = view('static run()V', (code) => code.op(0x57, 0x4b, 0xb1));
    expect(complete).toBe(false);
    expect(text).toEqual(['var0 = ?;', 'return;']);
  });
});
