// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { codeClass, type CodeBuilder } from '../../test/codeBuilder';
import { parseClass } from '../classfile/classFile';
import { readMethodFlow } from './methodFlow';

const text = 'Ljava/lang/String;';

function read(
  body: (code: CodeBuilder) => void,
  descriptor = `(${text}${text}I)${text}`,
  handlers: Parameters<typeof readMethodFlow>[0]['handlers'] = [],
) {
  const parsed = parseClass(codeClass('A', { [`static a${descriptor}`]: body }));
  if (!parsed.ok) throw new Error(parsed.message);
  const { pool, methods, name } = parsed.classFile;
  const code = methods[0]?.attributes.find(({ kind }) => kind === 'Code');
  if (code?.kind !== 'Code') throw new Error('no code');
  const context = { name, pool, bootstraps: [] };
  return readMethodFlow({ code: code.code, handlers }, 0x0008, descriptor, context);
}

describe('readMethodFlow', () => {
  it('joins what two branches bring', () => {
    // return c != 0 ? a : b
    const flow = read((code) => code.op(0x1c, 0x99, 0, 7, 0x2a, 0xa7, 0, 4, 0x2b, 0xb0));
    expect(flow?.returned).toEqual([0, 1]);
  });

  it('forgets what was in a variable that is set again', () => {
    const flow = read((code) => code.op(0x2b, 0x4b, 0x2a, 0xb0));
    expect(flow?.returned).toEqual([1]);
  });

  it('goes round a loop until nothing is new', () => {
    // do { x = a; a = b; b = x } while (c != 0); return a
    const flow = read((code) =>
      code.op(0x2a, 0x4e, 0x2b, 0x4b, 0x2d, 0x4c, 0x1c, 0x9a, 0xff, 0xf9, 0x2a, 0xb0),
    );
    expect(flow?.returned).toEqual([0, 1]);
  });

  it('takes the variables to where an exception is caught', () => {
    // try { b = a } catch { return b }
    const body = (code: CodeBuilder) => code.op(0x2a, 0x4c, 0x00, 0xb1, 0x57, 0x2b, 0xb0);
    const handler = { start: 0, end: 3, handler: 4, catchType: null };
    expect(read(body, undefined, [handler])?.returned).toEqual([0, 1]);
  });

  it('keeps long values from moving the others', () => {
    const flow = read(
      (code) => code.op(0x09, 0x37, 4, 0x16, 4, 0x58, 0x2b, 0xb0),
      `(J${text})${text}`,
    );
    // the long takes 0 and 1, so the text is in 2
    expect(flow?.returned).toEqual([]);
    expect(read((code) => code.op(0x2c, 0xb0), `(J${text})${text}`)?.returned).toEqual([1]);
  });

  it('gives up on subroutines, and on more work than a method is worth', () => {
    expect(read((code) => code.op(0xa8, 0, 3, 0xb1))).toBeNull();
    const handlers = Array.from({ length: 60_000 }, () => ({
      ...{ start: 0, end: 400, handler: 0, catchType: null },
    }));
    expect(read((code) => code.op(...new Array<number>(400).fill(0), 0xb1), '()V', handlers)).toBe(
      null,
    );
  });
});
