import type { ClassFile } from '../classfile/classFile';
import { classLiteral, type ClassFacts } from '../extract/classFacts';
import { IntList } from './intList';

// JVMS SE 26, table 4.6-A
const accPrivate = 0x0002;
const accStatic = 0x0008;

export interface GraphClass {
  path: string;
  name: string;
  // superclass first
  parents: string[];
  methods: Map<string, number>;
  annotations: readonly string[];
}

export interface Target {
  owner: string;
  // name and descriptor, `classLiteral`, or `className` for a text that may be a class name
  member: string;
}

export const className = 'text';
const maybeClassName = /^[\w$]+(?:[./][\w$]+)+$/;
const maxClassName = 200;

export interface GraphLimits {
  graphMethods: number;
  // distinct calls, and separately what they resolve to
  graphCalls: number;
  graphSteps: number;
}

/** calls are resolved later in resolve.ts, once all classes are known */
export class GraphClasses {
  readonly classes: GraphClass[] = [];
  readonly targets: Target[] = [];
  // callers[i] refers to target called[i]
  readonly callers = new IntList();
  readonly called = new IntList();
  readonly classOf = new IntList();
  readonly #flags = new IntList();
  readonly #names: string[] = [];
  readonly #numbers = new Map<string, number>();
  // loads a class by a name we can't see
  readonly loadsUnknown = new Set<number>();
  incomplete = false;
  readonly #limits: GraphLimits;

  constructor(limits: GraphLimits) {
    this.#limits = limits;
  }

  get size(): number {
    return this.classOf.length;
  }

  add(path: string, classFile: ClassFile, facts: ClassFacts, annotations: readonly string[]): void {
    if (this.size + classFile.methods.length > this.#limits.graphMethods) {
      this.incomplete = true;
      return;
    }
    const methods = new Map<string, number>();
    for (const { name, descriptor, flags } of classFile.methods) {
      methods.set(name + descriptor, this.size);
      this.classOf.push(this.classes.length);
      this.#flags.push(flags);
      this.#names.push(name + descriptor);
    }
    const { superName, interfaces, name } = classFile;
    const parents = superName === null ? interfaces : [superName, ...interfaces];
    this.classes.push({ path, name, parents, methods, annotations });
    this.#addCalls(methods, facts);
    this.incomplete ||= facts.incomplete;
  }

  name(method: number): string {
    return this.#names[method] ?? '';
  }

  isStatic(method: number): boolean {
    return (this.#flags.at(method) & accStatic) !== 0;
  }

  // no override possible
  isFixed(method: number): boolean {
    return (
      (this.#flags.at(method) & (accStatic | accPrivate)) !== 0 || this.name(method).startsWith('<')
    );
  }

  target(owner: string, member: string): number | undefined {
    return this.#numbers.get(`${owner} ${member}`);
  }

  #addCalls(methods: ReadonlyMap<string, number>, facts: ClassFacts): void {
    const seen = new Set<number>();
    const add = (caller: number, owner: string, member: string) => {
      const target = this.#number(owner, member);
      // both are below 2^26, so this stays exact
      const pair = caller * 2 ** 26 + target;
      if (seen.has(pair)) return;
      seen.add(pair);
      if (this.callers.length >= this.#limits.graphCalls) {
        this.incomplete = true;
        return;
      }
      this.callers.push(caller);
      this.called.push(target);
    };
    const named = new Set<number>();
    for (const { value, method } of facts.texts) {
      const caller = method === null ? undefined : methods.get(method);
      if (caller === undefined) continue;
      if (value.length <= maxClassName && maybeClassName.test(value)) {
        named.add(caller);
        add(caller, value.replaceAll('.', '/'), className);
      }
    }
    for (const { method } of facts.bootstraps) {
      const caller = methods.get(method ?? '');
      if (caller !== undefined) this.loadsUnknown.add(caller);
    }
    for (const { owner, name, descriptor, method } of facts.references) {
      const caller = method === null ? undefined : methods.get(method);
      if (caller === undefined) continue;
      if (loadsByName(owner, name) && !named.has(caller)) this.loadsUnknown.add(caller);
      // the JVM refuses java.* classes from a jar
      if (owner.startsWith('java/')) continue;
      add(caller, owner, name === classLiteral ? classLiteral : name + descriptor);
    }
  }

  #number(owner: string, member: string): number {
    const key = `${owner} ${member}`;
    let number = this.#numbers.get(key);
    if (number === undefined) {
      number = this.targets.length;
      this.#numbers.set(key, number);
      this.targets.push({ owner, member });
    }
    return number;
  }
}

const loadsByName = (owner: string, name: string) =>
  (owner === 'java/lang/Class' && name === 'forName') || name === 'loadClass';
