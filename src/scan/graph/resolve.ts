import { classLiteral } from '../extract/classFacts';
import { className, type GraphClasses } from './graphClasses';

// called by Java or the game soon after the object is handed over
const startedSoon =
  /^(?:run|call|get|accept|apply|test|compute|execute|handle|invoke|onEnable|findClass|loadClass)\(/;
// with more candidates than this a call isn't "near"
const maxNear = 8;
// nested jars can repeat a name
const maxSameName = 8;

export interface Resolved {
  all: number[];
  // near-certain targets
  near: number[];
}

const nothing: Resolved = { all: [], near: [] };

/**
 * If the type isn't known all subclasses count. May call dead code reachable, never the other way
 * round. Methods outside the jar lead nowhere.
 */
export class Resolver {
  readonly #graph: GraphClasses;
  readonly #byName = new Map<string, number[]>();
  readonly #children = new Map<number, number[]>();
  #steps: number;

  constructor(graph: GraphClasses, maxSteps: number) {
    this.#graph = graph;
    this.#steps = maxSteps;
    for (const [index, { name }] of graph.classes.entries()) {
      const same = this.#byName.get(name);
      if (!same) this.#byName.set(name, [index]);
      else if (same.length < maxSameName) same.push(index);
    }
    for (const [index, { parents }] of graph.classes.entries()) {
      for (const parent of parents.flatMap((name) => this.classes(name))) {
        const children = this.#children.get(parent);
        if (children) children.push(index);
        else this.#children.set(parent, [index]);
      }
    }
  }

  // later answers are incomplete
  get stopped(): boolean {
    return this.#steps < 0;
  }

  classes(name: string): readonly number[] {
    return this.#byName.get(name) ?? [];
  }

  resolve(owner: string, member: string): Resolved {
    const owners = this.classes(owner);
    if (owners.length === 0) return nothing;
    const found = owners.map((index) => this.#resolveIn(index, member));
    if (found.length === 1 && found[0]) return found[0];
    return { all: found.flatMap(({ all }) => all), near: found.flatMap(({ near }) => near) };
  }

  #resolveIn(owner: number, member: string): Resolved {
    if (member === className) return same(this.everyMethod(owner));
    const start = this.#own(owner, '<clinit>()V');
    if (member === classLiteral) {
      const made = [...start, ...this.#constructors(owner), ...this.outsideCalls(owner)];
      return { all: made, near: start };
    }
    // a field access only runs the class's <clinit>
    if (!member.includes('(')) return same(start);
    if (member.startsWith('<init>')) {
      const own = [...start, ...this.#own(owner, member)];
      const later = this.outsideCalls(owner);
      return {
        all: [...own, ...later],
        near: [...own, ...later.filter((method) => startedSoon.test(this.#graph.name(method)))],
      };
    }
    const declared = this.#declared(owner, member);
    if (declared !== null && this.#graph.isFixed(declared)) return same([...start, declared]);
    const all = this.#overrides(owner, member);
    if (declared !== null) all.push(declared);
    return { all: [...start, ...all], near: all.length <= maxNear ? [...start, ...all] : start };
  }

  // through a parent type it knows
  outsideCalls(index: number): number[] {
    const line = this.line(index);
    const known = line.some((ancestor) =>
      this.#graph.classes[ancestor]?.parents.some(
        (name) => !ownParents.includes(name) && this.classes(name).length === 0,
      ),
    );
    return line.flatMap((ancestor) =>
      [...(this.#graph.classes[ancestor]?.methods.values() ?? [])].filter(
        (method) =>
          !this.#graph.isFixed(method) && (known || objectMethod.test(this.#graph.name(method))),
      ),
    );
  }

  everyMethod(index: number): number[] {
    return [...(this.#graph.classes[index]?.methods.values() ?? [])];
  }

  #own(index: number, member: string): number[] {
    const method = this.#graph.classes[index]?.methods.get(member);
    return method === undefined ? [] : [method];
  }

  #constructors(index: number): number[] {
    return this.everyMethod(index).filter((method) =>
      this.#graph.name(method).startsWith('<init>'),
    );
  }

  // the class and everything above it, nearest first
  line(index: number): number[] {
    return this.#collect(index, (at) =>
      (this.#graph.classes[at]?.parents ?? []).flatMap((name) => this.classes(name)),
    );
  }

  #declared(owner: number, member: string): number | null {
    // usually declared right there, so skip the walk up
    const own = this.#own(owner, member)[0];
    if (own !== undefined) return own;
    for (const ancestor of this.line(owner)) {
      const method = this.#own(ancestor, member)[0];
      if (method !== undefined) return method;
    }
    return null;
  }

  #overrides(owner: number, member: string): number[] {
    if (!this.#children.has(owner)) return [];
    return this.#collect(owner, (at) => this.#children.get(at) ?? [])
      .slice(1)
      .flatMap((descendant) => this.#own(descendant, member));
  }

  // classes can extend each other in a circle
  #collect(start: number, next: (index: number) => readonly number[]): number[] {
    const found = new Set([start]);
    for (const index of found) {
      this.#steps -= 1;
      if (this.stopped) break;
      for (const other of next(index)) found.add(other);
    }
    return [...found];
  }
}

const same = (methods: number[]): Resolved => ({ all: methods, near: methods });
// add nothing that outside code could call
const ownParents = ['java/lang/Object', 'java/lang/Enum', 'java/lang/Record'];
const objectMethod = /^(?:toString|hashCode|equals|compareTo|close|finalize)\(/;
