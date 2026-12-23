export type Hiding = 'characters' | 'base64' | 'hex' | 'invisible' | 'method' | 'pieces';

/** undefined items aren't known */
export class NumberArray {
  from: string | undefined;
  // belongs to a static field, don't modify
  shared = false;

  constructor(
    public items: (number | undefined)[],
    public hiding: Hiding,
  ) {}

  numbers(): number[] | null {
    return this.items.every((item) => item !== undefined) ? this.items : null;
  }
}

export class ValueArray {
  shared = false;

  constructor(public items: Value[]) {}
}

/** String or StringBuilder. text null: not known */
export class TextObject {
  from: string | undefined;
  spelled = 0;

  constructor(
    public text: string | null = null,
    public hiding: Hiding = 'pieces',
  ) {}
}

/** undefined: nothing known */
export type Value = number | string | NumberArray | ValueArray | TextObject | undefined;

export function textOf(value: Value): string | null {
  if (typeof value === 'string') return value;
  return value instanceof TextObject ? value.text : null;
}

export function hidingOf(value: Value): Hiding | null {
  return value instanceof TextObject ? value.hiding : null;
}

export const isHiding = (hiding: Hiding | null) => hiding !== null && hiding !== 'pieces';

export function isKnown(value: Value): boolean {
  if (value instanceof NumberArray) return value.numbers() !== null;
  if (value instanceof ValueArray) return value.items.every(isKnown);
  return typeof value === 'number' || textOf(value) !== null;
}

/** rough cost of copying it */
export function sizeOf(value: Value): number {
  if (value instanceof NumberArray) return value.items.length;
  if (!(value instanceof ValueArray)) return 1;
  return value.items.reduce<number>((size, item) => size + sizeOf(item), 1);
}

export function fromOf(value: Value): string | undefined {
  return typeof value === 'object' && !(value instanceof ValueArray) ? value.from : undefined;
}
