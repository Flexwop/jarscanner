import type { Plugin } from 'vite';
import { indicatorGroups } from '../src/scan/rules/catalogue';

const id = 'virtual:rule-list';

// The /changes/ page needs names and counts, not the texts of every rule.
export function ruleList(): Plugin {
  return {
    name: 'rule-list',
    resolveId: (source) => (source === id ? `\0${id}` : undefined),
    load(source) {
      if (source !== `\0${id}`) return;
      const groups = indicatorGroups.map(({ slug, title, about, indicators }) => ({
        slug,
        title,
        about,
        rules: indicators.map(({ id, title, added }) => ({ id, title, added })),
      }));
      return `export const ruleGroups = ${JSON.stringify(groups)};`;
    },
  };
}
