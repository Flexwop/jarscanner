// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { codeClass, type CodeBuilder } from '../../test/codeBuilder';
import { buildZip } from '../../test/zipBuilder';
import { defaultLimits, type Limits } from '../limits';
import { scanJar } from '../scanJar';

type Methods = Parameters<typeof codeClass>[1];

const string = 'Ljava/lang/String;';
const address = 'https://pastebin.com/raw/abcd1234';
const loader = 'java/net/URLClassLoader';
const key = 0x2a;
const encode = (plain: string) =>
  String.fromCharCode(...[...plain].map((char) => char.charCodeAt(0) ^ key));

const end = (code: CodeBuilder) => code.op(0xb1);
const load = (code: CodeBuilder) =>
  code
    .construct('java/net/URL', `(${string})V`)
    .create(loader)
    .construct(loader, '([Ljava/net/URL;)V')
    .op(0xb1);
// `new String(new char[] { (char) (s.charAt(0) ^ 42), ... })` as a loop over a StringBuilder
const xor = (code: CodeBuilder) => {
  const builder = 'java/lang/StringBuilder';
  code.create(builder).construct(builder, '()V').op(0x4c, 0x03, 0x3d);
  const start = code.bytes.length;
  code.op(0x1c, 0x2a).call('java/lang/String', 'length', '()I').op(0xa2, 0, 23);
  code.op(0x2b, 0x2a, 0x1c).call('java/lang/String', 'charAt', '(I)C').op(0x10, key, 0x82, 0x92);
  code.call(builder, 'append', '(C)Ljava/lang/StringBuilder;').op(0x57, 0x84, 2, 1);
  code.op(0xa7, 0xff, start - code.bytes.length);
  code.op(0x2b).call(builder, 'toString', `()${string}`).op(0xb0);
};
const decoder: Methods = { [`static d(${string})${string}`]: xor };
const decrypt = (code: CodeBuilder) => code.callStatic('Dec', 'd', `(${string})${string}`);

async function scan(classes: Record<string, Methods>, limits: Partial<Limits> = {}) {
  const entries = Object.entries(classes).map(([name, methods]) => ({
    ...{ name: `${name}.class`, data: codeClass(name, methods) },
  }));
  const jar = new Blob([await buildZip(entries)]);
  const { findings } = await scanJar(jar, { ...defaultLimits, ...limits }, () => undefined);
  const evidence = (id: string) => findings?.find((finding) => finding.id === id)?.evidence ?? [];
  return { findings, evidence };
}
const inMain = (evidence: { path: string; found: string }[]) =>
  evidence.filter(({ path }) => path === 'Main.class').map(({ found }) => found);

describe('texts in static fields', () => {
  const uses = (code: CodeBuilder) => load(code.getStatic('Conf', 'URL', string));
  const sets = (code: CodeBuilder) => code.text(address).putStatic('Conf', 'URL', string);

  it.each<[string, Record<string, Methods>]>([
    ['by its own class', { Conf: { '<clinit>()V': (code) => end(sets(code)) } }],
    ['by another class', { Start: { 'onInitialize()V': (code) => end(sets(code)) } }],
  ])('are known where they are used when set once, %s', async (_, classes) => {
    const { findings, evidence } = await scan({ Main: { 'a()V': uses }, ...classes });
    expect(findings?.find(({ id }) => id === 'LOAD-001')?.severity).toBe('high');
    expect(evidence('LOAD-001')[0]).toMatchObject({
      ...{ path: 'Main.class', found: address, field: 'Conf.URL', hiding: null, offset: 0 },
    });
  });

  it('are not known when set twice or from something unknown', async () => {
    const twice = { '<clinit>()V': (code: CodeBuilder) => end(sets(sets(code))) };
    const unknown = {
      'a()V': (code: CodeBuilder) => end(sets(code)),
      'b()V': (code: CodeBuilder) => code.op(0x2a).putStatic('Conf', 'URL', string).op(0xb1),
    };
    // behind an endless loop, the first pass never gets there
    const later = {
      'a()V': (code: CodeBuilder) => end(sets(code)),
      'b()V': (code: CodeBuilder) =>
        end(code.op(0xa7, 0, 0).text('x').putStatic('Conf', 'URL', string)),
    };
    for (const Conf of [twice, unknown, later]) {
      const { evidence } = await scan({ Main: { 'a()V': uses }, Conf });
      expect(evidence('LOAD-001')).toEqual([]);
      expect(inMain(evidence('NET-005'))).toEqual([]);
    }
  });

  it('keep how they were hidden, which counts once', async () => {
    const Conf: Methods = {
      '<clinit>()V': (code) => end(code.hiddenText(address).putStatic('Conf', 'URL', string)),
    };
    const { findings, evidence } = await scan({ Main: { 'a()V': uses }, Conf });
    expect(findings?.find(({ id }) => id === 'OBF-001')?.count).toBe(1);
    expect(evidence('CHAIN-006').find(({ path }) => path === 'Main.class')).toMatchObject({
      ...{ found: address, field: 'Conf.URL', hiding: 'characters' },
    });
  });

  it('are joined with other texts', async () => {
    const { evidence } = await scan({
      Main: {
        'a()V': (code) =>
          end(
            code
              .getStatic('Conf', 'HOST', string)
              .concat('\u0001/raw/abcd1234', `(${string})${string}`)
              .op(0x57),
          ),
      },
      Conf: {
        '<clinit>()V': (code) =>
          end(code.text('https://pastebin.com').putStatic('Conf', 'HOST', string)),
      },
    });
    expect(inMain(evidence('NET-005'))).toEqual([address]);
  });
});

describe('tables of texts', () => {
  const table = `[${string}`;
  const item = (code: CodeBuilder, owner: string) =>
    code.getStatic(owner, 'T', table).int(1).op(0x32);

  it('are followed from the table to the method that decrypts one item', async () => {
    const { evidence } = await scan({
      Main: { 'a()V': (code) => end(decrypt(item(code, 'Conf')).op(0x57)) },
      Conf: {
        '<clinit>()V': (code) =>
          end(code.table(['x', encode(address)]).putStatic('Conf', 'T', table)),
      },
      Dec: decoder,
    });
    expect(evidence('NET-005')[0]).toMatchObject({ path: 'Main.class', hiding: 'method' });
    expect(inMain(evidence('CHAIN-006'))).toEqual([address]);
  });

  it('are followed when all items are decrypted in a loop', async () => {
    const Conf: Methods = {
      '<clinit>()V': (code) => {
        // String[] t = "...|...".split("\\|"); for (int i = 0; i < t.length; i++) t[i] = d(t[i]);
        code.text(`${encode('first')}|${encode(address)}`).text('\\|');
        code.call('java/lang/String', 'split', `(${string})${table}`).op(0x4b, 0x03, 0x3c);
        const start = code.bytes.length;
        code.op(0x1b, 0x2a, 0xbe, 0xa2, 0, 17).op(0x2a, 0x1b, 0x5c, 0x32);
        decrypt(code).op(0x53, 0x84, 1, 1, 0xa7, 0xff, start - code.bytes.length - 4);
        code.op(0x2a).putStatic('Conf', 'T', table).op(0xb1);
      },
    };
    const { evidence } = await scan({
      ...{ Main: { 'a()V': (code) => load(item(code, 'Conf')) }, Conf, Dec: decoder },
    });
    expect(evidence('LOAD-001').find(({ path }) => path === 'Main.class')).toMatchObject({
      ...{ found: address, field: 'Conf.T', hiding: 'method' },
    });
  });

  it('are followed through a method that returns one item', async () => {
    const get = `(I)${string}`;
    const { evidence } = await scan({
      Main: { 'a()V': (code) => load(code.int(1).callStatic('Conf', 'get', get)) },
      Conf: {
        '<clinit>()V': (code) =>
          end(
            code
              .table(['x', address], (value) => void code.hiddenText(value))
              .putStatic('Conf', 'T', table),
          ),
        [`static get${get}`]: (code) => code.getStatic('Conf', 'T', table).op(0x1a, 0x32).op(0xb0),
      },
    });
    expect(inMain(evidence('LOAD-001'))).toEqual([address]);
  });

  it('says nothing about ordinary tables', async () => {
    const { findings } = await scan({
      Main: { 'a()V': (code) => end(item(code, 'Conf').op(0x57)) },
      Conf: {
        '<clinit>()V': (code) => end(code.table(['red', 'green']).putStatic('Conf', 'T', table)),
      },
    });
    expect(findings?.map(({ id }) => id)).toEqual(['META-001']);
  });
});

describe('hostile classes', () => {
  const quick = async <T>(run: () => Promise<T>): Promise<T> => {
    const start = performance.now();
    const value = await run();
    expect(performance.now() - start).toBeLessThan(5000);
    return value;
  };

  it('end with tables in themselves, huge tables and decoders that call each other', async () => {
    const table = `[${string}`;
    const grow = (code: CodeBuilder) => code.int(65_535).table([]).op(0x57, 0x57, 0xa7, 0xff, 0xf3);
    const Conf: Methods = {
      '<clinit>()V': (code) =>
        end(code.table(['a']).op(0x59, 0x59, 0x03, 0x5f, 0x53).putStatic('Conf', 'T', table)),
      'grow()V': grow,
    };
    const calls = (other: string): Methods => ({
      [`static d(${string})${string}`]: (code) =>
        code
          .op(0x04, 0x05, 0x82, 0x92, 0x57, 0x2a)
          .callStatic(other, 'd', `(${string})${string}`)
          .op(0xb0),
    });
    const Main: Methods = {
      'a()V': (code) => {
        for (let i = 0; i < 1000; i++) decrypt(code.getStatic('Conf', 'T', table).op(3, 0x32));
        code.op(0xb1);
      },
    };
    await quick(() => scan({ Main, Conf, Dec: calls('Two'), Two: calls('Dec') }));
  });

  it('says so when the steps are used up before every class was read again', async () => {
    const readers = Object.fromEntries(
      Array.from({ length: 50 }, (_, i) => [
        `R${i}`,
        { 'a()V': (code: CodeBuilder) => end(decrypt(code.text(encode(address))).op(0x57)) },
      ]),
    );
    const { findings } = await quick(() => scan({ ...readers, Dec: decoder }, { foldSteps: 5000 }));
    expect(findings?.find(({ id }) => id === 'SCAN-003')).toBeDefined();
  });
});
