// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { codeClass, type CodeBuilder } from '../../test/codeBuilder';
import { ascii, buildZip, type EntrySpec } from '../../test/zipBuilder';
import type { Finding } from '../findings';
import { defaultLimits, type Limits } from '../limits';
import { scanJar } from '../scanJar';

// Names end in .invalid (RFC 2606), the webhook is made up.
type Methods = Parameters<typeof codeClass>[1];
type Options = Parameters<typeof codeClass>[2];
type Jar = Record<string, Methods | [Methods, Options]>;

const calls =
  (...targets: string[]) =>
  (code: CodeBuilder) => {
    for (const target of targets) {
      const [owner = '', name = ''] = target.split('.');
      code.callStatic(`ex/${owner}`, name);
    }
    code.op(0xb1);
  };
const address = 'https://files.example.invalid/update';
const open = (code: CodeBuilder) =>
  code.call('java/net/URL', 'openStream', '()Ljava/io/InputStream;').op(0xb1);
const fetches = (url: string) => (code: CodeBuilder) => open(code.text(url));
const defines = (code: CodeBuilder) =>
  code.call('ex/Mem', 'defineClass', '(Ljava/lang/String;[BII)Ljava/lang/Class;').op(0xb1);

const dropper: Jar = {
  Main: { 'onInitialize()V': calls('Stage.go') },
  Stage: { 'static go()V': calls('Net.get', 'Mem.def') },
  Net: { 'static get()V': fetches(address) },
  Mem: { 'static def()V': defines },
};

async function scan(jar: Jar, main = ['ex.Main'], limits: Partial<Limits> = {}) {
  const metadata = { schemaVersion: 1, id: 'x', entrypoints: { main } };
  const entries: EntrySpec[] = [
    { name: 'fabric.mod.json', data: ascii(JSON.stringify(metadata)) },
    ...Object.entries(jar).map(([name, spec]) => {
      const [methods, options] = Array.isArray(spec) ? spec : [spec, undefined];
      return { name: `ex/${name}.class`, data: codeClass(`ex/${name}`, methods, options) };
    }),
  ];
  const file = new Blob([await buildZip(entries)]);
  const { findings } = await scanJar(file, { ...defaultLimits, ...limits }, () => undefined);
  if (!findings) throw new Error('not scanned');
  return findings;
}
const find = (findings: Finding[], id: string) => findings.find((finding) => finding.id === id);
const short = (finding: Finding | undefined) =>
  finding && `${finding.severity} ${finding.link}${finding.unreached ? ' unreached' : ''}`;

describe('a program that downloads code, split over classes', () => {
  it('is found although its address has an ordinary name, with the way to each part', async () => {
    const chain = find(await scan(dropper), 'CHAIN-002');
    expect(short(chain)).toBe('medium calls');
    expect(chain?.evidence.map(({ rule, found, way }) => ({ rule, found, way }))).toEqual([
      { rule: undefined, found: address, way: ['ex/Stage.go()V', 'ex/Net.get()V'] },
      {
        ...{ rule: 'NET-001', found: 'java.net.URL.openStream' },
        way: ['ex/Stage.go()V', 'ex/Net.get()V'],
      },
      {
        ...{ rule: 'LOAD-002', found: 'ex.Mem.defineClass' },
        way: ['ex/Stage.go()V', 'ex/Mem.def()V'],
      },
    ]);
  });

  it.each<[name: string, changes: Jar]>([
    [
      'started as a thread',
      {
        Main: {
          'onInitialize()V': (code) =>
            code.create('ex/Work').construct('ex/Work', '()V').op(0x57, 0xb1),
        },
        Work: [
          { '<init>()V': (code) => code.op(0xb1), 'run()V': calls('Stage.go') },
          { interfaces: ['java/lang/Runnable'] },
        ],
      },
    ],
    [
      'started with a lambda',
      {
        Main: { 'onInitialize()V': (code) => code.lambda('ex/Stage', 'go', '()V').op(0x57, 0xb1) },
      },
    ],
    [
      'the address in a constant of another class',
      {
        Net: {
          'static get()V': (code) => open(code.getStatic('ex/Conf', 'HOST', '[Ljava/net/URL;')),
        },
        Conf: { '<clinit>()V': (code) => code.text(address).op(0x57, 0xb1) },
      },
    ],
  ])('is found when %s', async (_, changes) => {
    expect(short(find(await scan({ ...dropper, ...changes }), 'CHAIN-002'))).toBe('medium calls');
  });

  it('is High with a suspicious or a hidden address', async () => {
    for (const get of [
      fetches('https://pastebin.com/raw/abcd1234'),
      (code: CodeBuilder) => open(code.hiddenText(address)),
    ]) {
      const jar = { ...dropper, Net: { 'static get()V': get } };
      expect(short(find(await scan(jar), 'CHAIN-002'))).toBe('high calls');
    }
  });

  it('counts one step less in code that nothing starts', async () => {
    const findings = await scan({ ...dropper, Main: { 'onInitialize()V': calls() } });
    expect(short(find(findings, 'CHAIN-002'))).toBe('low calls unreached');
    expect(find(findings, 'LOAD-002')).toMatchObject({ severity: 'info', unreached: true });
  });

  it('is not made up from parts that different entry points use', async () => {
    const jar: Jar = {
      ...dropper,
      Main: { 'onInitialize()V': calls('Net.get') },
      Other: { 'onInitialize()V': calls('Mem.def') },
    };
    delete jar.Stage;
    expect(find(await scan(jar, ['ex.Main', 'ex.Other']), 'CHAIN-002')).toBeUndefined();
  });

  it('is not made up from parts that are far apart', async () => {
    const steps = Object.fromEntries(
      Array.from({ length: 5 }, (_, i) => [
        `S${i}`,
        { 'static go()V': calls(i === 4 ? 'Mem.def' : `S${i + 1}.go`) },
      ]),
    );
    const jar = { ...dropper, ...steps, Stage: { 'static go()V': calls('Net.get', 'S0.go') } };
    expect(find(await scan(jar), 'CHAIN-002')).toBeUndefined();
  });

  it('leaves out files of the jar itself and library repositories', async () => {
    const resource = (code: CodeBuilder) => {
      code.text(address);
      code.call('java/lang/Class', 'getResource', '(Ljava/lang/String;)Ljava/net/URL;');
      return open(code);
    };
    for (const get of [resource, fetches('https://repo1.maven.org/maven2/a.jar')]) {
      const jar = { ...dropper, Net: { 'static get()V': get } };
      expect(find(await scan(jar), 'CHAIN-002')).toBeUndefined();
    }
  });

  it('falls back to the same package when the calls cannot be followed, and says so', async () => {
    const jar: Jar = {
      ...dropper,
      Net: { 'static get()V': fetches('https://pastebin.com/raw/abcd1234') },
    };
    const findings = await scan(jar, ['ex.Main'], { graphCalls: 2 });
    expect(short(find(findings, 'CHAIN-002'))).toBe('high place');
    expect(find(findings, 'SCAN-004')).toMatchObject({ severity: 'low' });
  });
});

it('finds a program that is downloaded, saved and started by different classes', async () => {
  const jar: Jar = {
    Main: { 'onInitialize()V': calls('Net.get', 'Save.to', 'Start.go') },
    Net: { 'static get()V': fetches(address) },
    Save: {
      'static to()V': (code) =>
        code.text('helper.exe').call('java/nio/file/Files', 'write', '()V').op(0xb1),
    },
    Start: { 'static go()V': (code) => code.call('java/lang/ProcessBuilder', 'start').op(0xb1) },
  };
  const chain = find(await scan(jar), 'CHAIN-003');
  expect(short(chain)).toBe('medium calls');
  expect(chain?.evidence).toHaveLength(4);
});

describe('the token of the running game', () => {
  // into a file, can't be followed from there
  const keep = (code: CodeBuilder) =>
    code.op(0x01, 0x5f).call('java/io/Writer', 'write', '(Ljava/lang/String;)V').op(0xb1);
  const token = (code: CodeBuilder) =>
    keep(code.op(0x01).call('net/minecraft/class_320', 'method_1674', '()Ljava/lang/String;'));
  const jar = (send: string, take = token): Jar => ({
    Main: { 'onInitialize()V': calls('Take.it', 'Send.it') },
    Take: { 'static it()V': take },
    Send: { 'static it()V': fetches(send) },
  });
  const webhook = `https://discord.com/api/webhooks/123456789012345678/${'fake-Token_'.repeat(6)}`;

  it('matters where it goes', async () => {
    expect(short(find(await scan(jar(webhook)), 'CHAIN-001'))).toBe('high calls');
    expect(short(find(await scan(jar(address)), 'CHAIN-001'))).toBe('medium calls');
    // followed to the end, so the address next to it means nothing
    const drops = (code: CodeBuilder) =>
      code.op(0x01).call('net/minecraft/class_320', 'method_1674', '()Ljava/lang/String;').op(0xb1);
    expect(find(await scan(jar(address, drops)), 'CHAIN-001')).toBeUndefined();
    const mojang = 'https://api.minecraftservices.com/minecraft/profile/skins';
    expect(find(await scan(jar(mojang)), 'CHAIN-001')).toBeUndefined();
  });

  it.each([
    ['net/minecraft/util/Session', 'func_148254_d'],
    ['net/minecraft/client/User', 'm_92547_'],
  ])('is recognised in Forge mods: %s.%s', async (owner, name) => {
    const take = (code: CodeBuilder) =>
      keep(code.op(0x01).call(owner, name, '()Ljava/lang/String;'));
    expect(short(find(await scan(jar(webhook, take)), 'CHAIN-001'))).toBe('high calls');
  });

  it('is there to join servers', async () => {
    const joins = (code: CodeBuilder) => {
      code.call('com/mojang/authlib/minecraft/MinecraftSessionService', 'joinServer');
      return token(code);
    };
    const findings = await scan(jar(webhook, joins));
    expect(find(findings, 'CHAIN-001')).toBeUndefined();
    expect(find(findings, 'CRED-001')?.severity).toBe('low');
    // not for another method of the same class
    const both = jar(webhook);
    const Take = { ...both.Take, 'static join()V': joins } as Methods;
    expect(short(find(await scan({ ...both, Take }), 'CHAIN-001'))).toBe('high calls');
  });
});

describe('texts that another class decrypts', () => {
  const signature = '(Ljava/lang/String;)Ljava/lang/String;';
  const plain = 'https://pastebin.com/raw/abcd1234';
  const hidden = btoa([...plain].reverse().join(''));
  const decoder: Methods = {
    [`static d${signature}`]: (code) =>
      code
        .create('java/lang/StringBuilder')
        .create('java/lang/String')
        .callStatic('java/util/Base64', 'getDecoder', '()Ljava/util/Base64$Decoder;')
        .op(0x2a)
        .call('java/util/Base64$Decoder', 'decode', '(Ljava/lang/String;)[B')
        .construct('java/lang/String', '([B)V')
        .construct('java/lang/StringBuilder', '(Ljava/lang/String;)V')
        .call('java/lang/StringBuilder', 'reverse', '()Ljava/lang/StringBuilder;')
        .call('java/lang/StringBuilder', 'toString', '()Ljava/lang/String;')
        .op(0xb0),
  };
  const caller = (code: CodeBuilder) => open(code.text(hidden).callStatic('ex/Zz', 'd', signature));

  // caller first in one jar and last in the other
  it.each([
    ['before', { Main: { 'onInitialize()V': caller }, Zz: decoder }],
    ['after', { Zz: decoder, Main: { 'onInitialize()V': caller } }],
  ])('are checked like any other when the caller is read %s it', async (_, jar) => {
    const findings = await scan(jar);
    expect(find(findings, 'CHAIN-006')?.severity).toBe('high');
    expect(find(findings, 'NET-005')?.evidence[0]).toMatchObject({
      ...{ path: 'ex/Main.class', found: plain, hiding: 'method', from: `"${hidden}"` },
    });
    expect(find(findings, 'OBF-003')?.count).toBe(1);
  });
});
