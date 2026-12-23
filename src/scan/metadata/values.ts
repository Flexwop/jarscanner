// Keys come from the file and can be `__proto__` or `constructor`, so own properties only.

function isTable(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function field(value: unknown, key: string): unknown {
  return isTable(value) && Object.hasOwn(value, key) ? value[key] : undefined;
}

export function pairs(value: unknown): [key: string, value: unknown][] {
  return isTable(value) ? Object.entries(value) : [];
}

/** null for anything else and for empty text */
export function text(value: unknown): string | null {
  if (typeof value === 'number') return String(value);
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

export function list(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  return value === undefined || value === null ? [] : [value];
}

export function texts(value: unknown): string[] {
  return list(value).flatMap((item) => text(item) ?? []);
}

/** no prototype */
export function emptyTable(): Record<string, unknown> {
  return Object.create(null) as Record<string, unknown>;
}

export interface Parsed {
  value: unknown;
  error: string | null;
}
