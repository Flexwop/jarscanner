// built by scripts/rule-list.ts
declare module 'virtual:rule-list' {
  export const ruleGroups: readonly {
    slug: string;
    title: string;
    about: string;
    rules: readonly { id: string; title: string; added?: string }[];
  }[];
}
