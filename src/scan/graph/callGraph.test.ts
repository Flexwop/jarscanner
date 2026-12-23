// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { codeClass, type CodeBuilder } from '../../test/codeBuilder';
import { parseClass } from '../classfile/classFile';
import { readClassFacts } from '../extract/classFacts';
import { defaultLimits } from '../limits';
import { CallGraph } from './callGraph';
import { EntryPoints } from './entryPoints';
import { GraphClasses, type GraphLimits } from './graphClasses';

type Methods = Parameters<typeof codeClass>[1];
type Options = Parameters<typeof codeClass>[2];

function build(
  classes: Record<string, Methods | [Methods, Options]>,
  starts: string[] = [],
  limits: Partial<GraphLimits> = {},
  service = 'cpw.mods.modlauncher.api.ITransformationService',
) {
  const all = { ...defaultLimits, ...limits };
  const graph = new GraphClasses(all);
  for (const [name, spec] of Object.entries(classes)) {
    const [methods, options] = Array.isArray(spec) ? spec : [spec, undefined];
    const parsed = parseClass(codeClass(name, methods, options));
    if (!parsed.ok) throw new Error(parsed.message);
    const facts = readClassFacts(parsed.classFile, { steps: 1_000_000 });
    const annotations = options?.annotation === undefined ? [] : [options.annotation];
    graph.add(`${name}.class`, parsed.classFile, facts, annotations);
  }
  const entryPoints = new EntryPoints();
  entryPoints.addServices(`META-INF/services/${service}`, starts.join('\n'));
  const calls = new CallGraph(graph, entryPoints, all);
  const method = (name: string) => {
    const [owner = '', member = ''] = name.split('.');
    const found = calls.method(`${owner}.class`, member);
    if (found === null) throw new Error(`no method ${name}`);
    return found;
  };
  return {
    calls,
    reached: (name: string) => calls.isReached(method(name)),
    connect: (parts: string[], maxCalls: number, maxTotal?: number) => {
      const places = parts.map((name) => ({ places: [method(name)], isText: false }));
      const found = calls.connect(places, maxCalls, maxTotal);
      return found?.ways.map((way) => way.map((step) => calls.describe(step))) ?? null;
    },
  };
}
const end = (code: CodeBuilder) => code.op(0xb1);
const callsStatic =
  (...targets: string[]) =>
  (code: CodeBuilder) => {
    for (const target of targets) {
      const [owner = '', name = ''] = target.split('.');
      code.callStatic(owner, name);
    }
    code.op(0xb1);
  };
const makes = (owner: string) => (code: CodeBuilder) =>
  code.create(owner).construct(owner, '()V').op(0x57, 0xb1);

describe('what an entry point leads to', () => {
  it('follows static calls, constructors and static initialisers', () => {
    const { reached, calls } = build(
      {
        Main: { 'run()V': callsStatic('A.a') },
        A: { 'static a()V': makes('B'), 'static unused()V': end },
        B: { '<clinit>()V': end, '<init>()V': callsStatic('C.c'), 'plain()V': end },
        C: { 'static c()V': end },
        Other: { 'static a()V': callsStatic('A.unused') },
      },
      ['Main'],
    );
    expect(calls.knowsReach).toBe(true);
    for (const name of ['Main.run()V', 'A.a()V', 'B.<clinit>()V', 'B.<init>()V', 'C.c()V']) {
      expect(reached(name), name).toBe(true);
    }
    for (const name of ['A.unused()V', 'B.plain()V', 'Other.a()V']) {
      expect(reached(name), name).toBe(false);
    }
  });

  it('counts every override of a method and looks for it in the classes above', () => {
    const { reached } = build(
      {
        Main: {
          'run()V': (code) => code.op(1).call('Base', 'go').op(1).call('Two', 'up').op(0xb1),
        },
        Base: { 'go()V': end, 'up()V': end },
        One: [{ 'go()V': end }, { parent: 'Base' }],
        Two: [{ 'go()V': end, 'other()V': end }, { parent: 'One' }],
        Alone: { 'go()V': end },
      },
      ['Main'],
    );
    for (const name of ['Base.go()V', 'One.go()V', 'Two.go()V', 'Base.up()V']) {
      expect(reached(name), name).toBe(true);
    }
    expect(reached('Two.other()V')).toBe(false);
    expect(reached('Alone.go()V')).toBe(false);
  });

  it('follows interfaces, lambdas and objects that are handed to other code', () => {
    const { reached } = build(
      {
        Main: {
          'run()V': (code) =>
            code.op(1).call('Step', 'go').lambda('Main', 'lambda$0', '()V').op(0x57),
          'tick()V': makes('Listener'),
        },
        Step: { 'go()V': end },
        Impl: [{ 'go()V': end }, { interfaces: ['Step'] }],
        Listener: [{ '<init>()V': end, 'onJoin()V': end }, { interfaces: ['org/bukkit/Listener'] }],
      },
      ['Main'],
    );
    expect(reached('Impl.go()V')).toBe(true);
    expect(reached('Listener.onJoin()V')).toBe(true);
  });

  it('starts at annotated classes and at one member, if only that is named', () => {
    const mixin = 'Lorg/spongepowered/asm/mixin/Mixin;';
    const { reached } = build(
      {
        Changes: [{ 'private onTick()V': end }, { annotation: mixin }],
        Named: { 'static init()V': end, 'static other()V': end },
      },
      ['Named::init'],
    );
    expect(reached('Changes.onTick()V')).toBe(true);
    expect(reached('Named.init()V')).toBe(true);
    expect(reached('Named.other()V')).toBe(false);
  });

  it('follows the name of a class in a text and gives up on names it does not know', () => {
    const forName = (code: CodeBuilder) =>
      code.callStatic('java/lang/Class', 'forName', '(Ljava/lang/String;)Ljava/lang/Class;');
    const classes = (body: (code: CodeBuilder) => CodeBuilder) => ({
      Main: { 'run()V': (code: CodeBuilder) => forName(body(code)).op(0x57, 0xb1) },
      'x/Hidden': { 'start()V': end },
    });
    const known = build(
      classes((code) => code.text('x.Hidden')),
      ['Main'],
    );
    expect(known.reached('x/Hidden.start()V')).toBe(true);
    expect(known.calls.knowsReach).toBe(true);
    const unknown = build(
      classes((code) => code.op(0x2a)),
      ['Main'],
    );
    expect(unknown.calls.knowsReach).toBe(false);
  });

  it('is not known without an entry point', () => {
    expect(build({ A: { 'a()V': end } }).calls.knowsReach).toBe(false);
  });

  it('is not known from a service that only code asks for, but follows that', () => {
    const classes = {
      Driver: { 'connect()V': callsStatic('Used.go') },
      Used: { 'static go()V': end },
      Alone: { 'static go()V': end },
    };
    const { calls, reached } = build(classes, ['Driver'], {}, 'java.sql.Driver');
    expect(calls.knowsReach).toBe(false);
    expect(reached('Used.go()V')).toBe(true);
    expect(reached('Alone.go()V')).toBe(false);
    expect(build(classes, ['Driver']).calls.knowsReach).toBe(true);
  });
});

describe('connect', () => {
  const classes = {
    Main: { 'run()V': callsStatic('Stage.go') },
    Stage: { 'static go()V': callsStatic('Net.get', 'Mem.define') },
    Net: { 'static get()V': callsStatic('Http.open') },
    Http: { 'static open()V': end },
    Mem: { 'static define()V': end },
  };

  it('finds the nearest method that leads to all parts, and the ways', () => {
    const { connect } = build(classes, ['Main']);
    expect(connect(['Http.open()V', 'Mem.define()V'], 3)).toEqual([
      ['Stage.go()V', 'Net.get()V', 'Http.open()V'],
      ['Stage.go()V', 'Mem.define()V'],
    ]);
  });

  it('keeps to the limits for each way and for all together', () => {
    const { connect } = build(classes, ['Main']);
    expect(connect(['Http.open()V', 'Mem.define()V'], 1)).toBeNull();
    expect(connect(['Http.open()V', 'Mem.define()V'], 2, 2)).toBeNull();
    expect(connect(['Http.open()V', 'Mem.define()V'], 2, 3)).not.toBeNull();
  });

  it('does not connect code through a static initialiser', () => {
    const { connect } = build(
      {
        Main: { 'static run()V': callsStatic('A.a', 'B.b') },
        A: { '<clinit>()V': callsStatic('Net.get'), 'static a()V': end },
        B: { 'static b()V': callsStatic('Mem.define') },
        Net: { 'static get()V': end },
        Mem: { 'static define()V': end },
      },
      ['Main'],
    );
    expect(connect(['Net.get()V', 'Mem.define()V'], 4)).toBeNull();
    expect(connect(['Net.get()V', 'Mem.define()V'], Infinity)).not.toBeNull();
  });
});

describe('hostile graphs', () => {
  const quick = <T>(run: () => T, ms = 5000): T => {
    const start = performance.now();
    const value = run();
    expect(performance.now() - start).toBeLessThan(ms);
    return value;
  };

  it('ends for methods that call each other and classes that extend each other in circles', () => {
    const { reached, calls } = quick(() =>
      build(
        {
          A: [{ 'a()V': (code) => code.op(1).call('B', 'b').op(0xb1) }, { parent: 'B' }],
          B: [{ 'b()V': (code) => code.op(1).call('A', 'missing').op(0xb1) }, { parent: 'A' }],
          Self: [{ 'a()V': callsStatic('Self.a') }, { parent: 'Self', interfaces: ['Self'] }],
        },
        ['A'],
      ),
    );
    expect(reached('B.b()V')).toBe(true);
    expect(calls.incomplete).toBe(false);
  });

  it('follows 100,000 methods, each called by the one before, without recursion', () => {
    const perClass = 1000;
    const count = 100;
    const classes = Object.fromEntries(
      Array.from({ length: count }, (_, c) => [
        `C${c}`,
        Object.fromEntries(
          Array.from({ length: perClass }, (_, m) => {
            const last = m === perClass - 1;
            return [`static m${m}()V`, callsStatic(last ? `C${c + 1}.m0` : `C${c}.m${m + 1}`)];
          }),
        ),
      ]),
    );
    const { reached, connect, calls } = quick(() => build(classes, ['C0::m0']), 20_000);
    expect(calls.knowsReach).toBe(true);
    expect(reached(`C${count - 1}.m${perClass - 1}()V`)).toBe(true);
    const ways = quick(() => connect(['C0.m0()V', `C${count - 1}.m${perClass - 1}()V`], Infinity));
    // 100,000 calls, only the ends are kept
    expect(ways?.[1]).toHaveLength(12);
  });

  it('stops at each limit and says so', () => {
    const wide = Object.fromEntries([
      ['Main', { 'run()V': (code: CodeBuilder) => code.op(1).call('Base', 'go').op(0xb1) }],
      ['Base', { 'go()V': end }],
      ...Array.from({ length: 50 }, (_, i) => [`S${i}`, [{ 'go()V': end }, { parent: 'Base' }]]),
    ]) as Record<string, Methods | [Methods, Options]>;
    expect(build(wide, ['Main']).calls.incomplete).toBe(false);
    for (const limits of [{ graphMethods: 20 }, { graphCalls: 10 }, { graphSteps: 20 }]) {
      const { calls } = build(wide, ['Main'], limits);
      expect(calls.incomplete, JSON.stringify(limits)).toBe(true);
      expect(calls.knowsReach).toBe(false);
    }
  });
});
