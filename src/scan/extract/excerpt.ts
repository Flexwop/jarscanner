const maxShown = 200;

export function excerpt(text: string, at = 0, max = maxShown): string {
  if (text.length <= max) return text;
  const start = Math.max(0, at - 40);
  const end = Math.min(text.length, start + max);
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
}

const maxName = 300;

/** names can have 65,535 characters */
export const cutName = (name: string) =>
  name.length > maxName ? `${name.slice(0, maxName)}…` : name;
