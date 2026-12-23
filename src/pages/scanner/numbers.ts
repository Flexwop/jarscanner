export function formatNumber(value: number): string {
  return value.toLocaleString('en');
}

/** "1 class", "1,204 classes" */
export function count(value: number, singular: string, plural = `${singular}s`): string {
  return `${formatNumber(value)} ${value === 1 ? singular : plural}`;
}

/** 1024-based, like Windows Explorer */
export function formatBytes(bytes: number): string {
  const units = ['bytes', 'kB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const rounded = unit === 0 || Number.isInteger(value) ? value : Number(value.toFixed(1));
  return `${formatNumber(rounded)} ${units[unit]}`;
}
