import type { Entry } from './entries';

// only rule ids: no file name, hash or anything out of the file
export function reportUrl(entries: readonly Entry[]): string {
  const rules = [...new Set(entries.map(({ main }) => main.id))].join(', ');
  const query = new URLSearchParams({
    title: 'Finding is wrong or unclear',
    body: `Rules in the result: ${rules || 'none'}\n\nWhich one, and why:\n\nMod or plugin, with a download link if it is public:\n`,
  });
  return `https://github.com/Flexwop/jarscanner/issues/new?${query.toString()}`;
}
